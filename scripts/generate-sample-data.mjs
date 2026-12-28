#!/usr/bin/env node
// Generates the sample data that getting-started/sample-data.md loads.
//
//   node scripts/generate-sample-data.mjs [output directory, default static/sample-data]
//
// The logs, metrics, and traces describe the same simulated requests to a shop that runs on
// Kubernetes, so their counts agree. The output is the same on every run. Pages show query results from this
// data: after a change, run scripts/check-examples.mjs and update them.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const START = Date.UTC(2026, 11, 1);
const REQUESTS = 45_000;
const REQUEST_INTERVAL = 80; // ms, one hour in total
const INCIDENT = [20 * 60_000, 30 * 60_000]; // payment provider timeouts
const SCRAPE_INTERVAL = 15_000;
const BOUNDS = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const METHODS = { frontend: ['GET', 'POST'], checkout: ['POST'], payment: ['POST'], inventory: ['GET'] };
const CODES = [200, 500, 504];
const NAMESPACE = 'shop';
const PODS = {
  frontend: ['frontend-7d9c5b6f8d-4kxqz', 'frontend-7d9c5b6f8d-t8wvn'],
  checkout: ['checkout-5f6b8c7d9-9hj2m', 'checkout-5f6b8c7d9-rq7lc'],
  payment: ['payment-6c8d9f7b54-2vnfx', 'payment-6c8d9f7b54-mz6pd'],
  inventory: ['inventory-84d7f6c5b9-c5gts', 'inventory-84d7f6c5b9-xw9bk'],
};
const MEMORY_MIB = { frontend: 180, checkout: 140, payment: 120, inventory: 260 };

// mulberry32
let state = 42;
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const integer = (min, max) => min + Math.floor(random() * (max - min + 1));
const hex = bytes => Array.from({ length: bytes }, () => integer(0, 255).toString(16).padStart(2, '0')).join('');

// Protobuf encoding for the OTLP messages.
function varint(value) {
  const bytes = [];
  let rest = BigInt(value);
  do {
    const byte = Number(rest & 127n);
    rest >>= 7n;
    bytes.push(rest ? byte | 128 : byte);
  } while (rest);
  return Buffer.from(bytes);
}
const int = (field, value) => Buffer.concat([varint(field << 3), varint(value)]);
const bytes = (field, value) => {
  const content = Buffer.from(value);
  return Buffer.concat([varint((field << 3) | 2), varint(content.length), content]);
};
const message = (field, ...parts) => bytes(field, Buffer.concat(parts));
const fixed64 = value => {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  return buffer;
};
const float64 = value => {
  const buffer = Buffer.alloc(8);
  buffer.writeDoubleLE(value);
  return buffer;
};
const fixed = (field, value) => Buffer.concat([varint((field << 3) | 1), fixed64(value)]);
const double = (field, value) => Buffer.concat([varint((field << 3) | 1), float64(value)]);
const nanos = ms => BigInt(ms) * 1_000_000n;
const attributes = (field, values) =>
  Object.entries(values).map(([key, value]) =>
    message(field, bytes(1, key), message(2, typeof value === 'number' ? int(3, value) : bytes(1, value))),
  );

const logs = [];
const spans = new Map();
const containers = [];

const podOf = (service, replica) => PODS[service][replica];
const counters = new Map();
const histograms = new Map();
for (const [service, methods] of Object.entries(METHODS)) {
  for (const replica of [0, 1]) {
    const pod = podOf(service, replica);
    const target = { job: service, instance: `10.244.${replica + 1}.${10 + containers.length}:8080`, namespace: NAMESPACE, pod };
    spans.set(pod, { service, items: [] });
    containers.push({ labels: { namespace: NAMESPACE, pod, container: service }, service });
    histograms.set(pod, { labels: target, buckets: BOUNDS.concat(Infinity).map(() => 0), sum: 0, count: 0 });
    for (const method of methods) {
      for (const code of CODES) {
        counters.set([pod, method, code].join(), { labels: { ...target, method, code: String(code) }, value: 0 });
      }
    }
  }
}

const counterPoints = [];
const histogramPoints = [];
const cpuPoints = [];
const memoryPoints = [];
const restartPoints = [];
function scrape(ts) {
  const time = nanos(ts);
  for (const { labels, value } of counters.values()) {
    counterPoints.push(message(1, fixed(2, nanos(START)), fixed(3, time), double(4, value), ...attributes(7, labels)));
  }
  containers.forEach(({ labels, service }, index) => {
    const minutes = (ts - START) / 60_000;
    // 0.02 cores when idle, plus 4 ms for each request.
    const cpu = minutes * 60 * 0.02 + histograms.get(labels.pod).count * 0.004;
    const memory = Math.round((MEMORY_MIB[service] + 6 * Math.sin(minutes / 7 + index)) * 1024 * 1024);
    cpuPoints.push(message(1, fixed(2, nanos(START)), fixed(3, time), double(4, cpu), ...attributes(7, labels)));
    memoryPoints.push(message(1, fixed(3, time), double(4, memory), ...attributes(7, labels)));
    restartPoints.push(message(1, fixed(2, nanos(START)), fixed(3, time), double(4, 0), ...attributes(7, labels)));
  });
  for (const { labels, buckets, sum, count } of histograms.values()) {
    histogramPoints.push(
      message(
        1,
        fixed(2, nanos(START)),
        fixed(3, time),
        fixed(4, count),
        double(5, sum),
        bytes(6, Buffer.concat(buckets.map(fixed64))),
        bytes(7, Buffer.concat(BOUNDS.map(float64))),
        ...attributes(9, labels),
      ),
    );
  }
}

function handle({ service, method, route, name, ts, duration, status, level, text, trace, parent, replica }) {
  const pod = podOf(service, replica);
  logs.push({
    ts, namespace: NAMESPACE, pod, service, level, message: text, status, duration_ms: duration,
    ...(trace && { trace_id: trace }),
  });

  counters.get([pod, method, status].join()).value += 1;
  const histogram = histograms.get(pod);
  histogram.buckets[BOUNDS.concat(Infinity).findIndex(bound => duration / 1000 <= bound)] += 1;
  histogram.sum += duration / 1000;
  histogram.count += 1;

  if (!trace) return null;
  const id = hex(8);
  spans.get(pod).items.push(
    message(
      2,
      bytes(1, Buffer.from(trace, 'hex')),
      bytes(2, Buffer.from(id, 'hex')),
      ...(parent ? [bytes(4, Buffer.from(parent, 'hex'))] : []),
      bytes(5, name),
      int(6, 2), // SPAN_KIND_SERVER
      fixed(7, nanos(ts)),
      fixed(8, nanos(ts + duration)),
      ...attributes(9, { 'http.request.method': method, 'http.route': route, 'http.response.status_code': status }),
      status >= 500 ? message(15, bytes(2, text), int(3, 2)) : message(15), // STATUS_CODE_ERROR or UNSET
    ),
  );
  return id;
}

let nextScrape = START;
for (let i = 0; i < REQUESTS; i += 1) {
  const ts = START + i * REQUEST_INTERVAL;
  for (; nextScrape <= ts; nextScrape += SCRAPE_INTERVAL) scrape(nextScrape);

  const offset = ts - START;
  const replica = i % 2;
  // Two of every nine requests place an order. The others browse products.
  if (i % 9 === 3 || i % 9 === 7) {
    const failed = offset >= INCIDENT[0] && offset < INCIDENT[1] && random() < 0.2;
    const trace = failed || random() < 0.02 ? hex(16) : null;
    const order = integer(100_000, 999_999);
    const status = failed ? 504 : 200;
    const level = failed ? 'ERROR' : 'INFO';
    const pay = failed ? integer(3000, 3200) : integer(20, 170);
    const place = pay + integer(10, 50);
    const total = place + integer(5, 25);
    const cause = random() < 0.02 ? 'critical error: payment provider unreachable' : 'payment error: provider timeout';
    const common = { method: 'POST', status, level, trace, replica };
    const root = handle({
      ...common, service: 'frontend', route: '/checkout', name: 'POST /checkout', ts, duration: total,
      text: `POST /checkout status=${status} order_id=${order}`,
    });
    const child = handle({
      ...common, service: 'checkout', route: '/orders', name: 'PlaceOrder', ts: ts + 2, duration: place, parent: root,
      text: failed ? `order failed order_id=${order}` : `order placed order_id=${order}`,
    });
    handle({
      ...common, service: 'payment', route: '/charge', name: 'Charge', ts: ts + 5, duration: pay, parent: child,
      text: failed ? `${cause} order_id=${order}` : `payment accepted order_id=${order}`,
    });
  } else {
    const roll = random();
    const failed = roll < 0.0005;
    const slow = !failed && roll < 0.003;
    const trace = failed || random() < 0.02 ? hex(16) : null;
    const status = failed ? 500 : 200;
    const page = integer(1, 40);
    const list = slow ? integer(300, 450) : integer(5, 60);
    const common = { method: 'GET', status, trace, replica };
    const root = handle({
      ...common, service: 'frontend', route: '/products', name: 'GET /products', ts, duration: list + integer(5, 25),
      level: failed ? 'ERROR' : 'INFO', text: `GET /products status=${status} page=${page}`,
    });
    handle({
      ...common, service: 'inventory', route: '/items', name: 'ListItems', ts: ts + 2, duration: list, parent: root,
      level: failed ? 'ERROR' : slow ? 'WARN' : 'INFO',
      text: failed
        ? 'connection error: connection reset by peer'
        : slow ? `Warning: slow query on table items page=${page}` : `listed items page=${page}`,
    });
  }
}
scrape(nextScrape);

const counter = (name, points) => message(2, bytes(1, name), message(7, ...points, int(2, 2), int(3, 1)));
const metrics = message(
  1,
  message(
    2,
    counter('http.requests', counterPoints),
    counter('container_cpu_usage_seconds', cpuPoints),
    counter('kube_pod_container_status_restarts', restartPoints),
    message(2, bytes(1, 'container_memory_working_set_bytes'), message(5, ...memoryPoints)),
    message(2, bytes(1, 'http.request.duration'), bytes(3, 's'), message(9, ...histogramPoints, int(2, 2))),
  ),
);
const traces = Buffer.concat(
  [...spans].map(([pod, { service, items }]) =>
    message(
      1,
      message(1, ...attributes(1, { 'service.name': service, 'k8s.namespace.name': NAMESPACE, 'k8s.pod.name': pod })),
      message(2, message(1, bytes(1, 'sample-data')), ...items),
    ),
  ),
);
const ndjson = logs.map(line => JSON.stringify(line)).join('\n') + '\n';

const output = process.argv[2] ?? 'static/sample-data';
mkdirSync(output, { recursive: true });
for (const [name, content] of [['logs.ndjson', ndjson], ['metrics.pb', metrics], ['traces.pb', traces]]) {
  const compressed = gzipSync(content, { level: 9 });
  writeFileSync(path.join(output, `${name}.gz`), compressed);
  console.log(`${name}: ${Buffer.byteLength(content)} bytes, ${compressed.length} compressed`);
}
