---
keywords: [Kubernetes deployment, GreptimeDB infrastructure, testing, tools]
description: Guide for deploying GreptimeDB infrastructure testing tools on Kubernetes.
---

# Deploy GreptimeDB Infrastructure Tests

In this guide, you will learn how to deploy GreptimeDB infrastructure testing tools on Kubernetes.

import PreKindHelm from './_pre_kind_helm.mdx';

<PreKindHelm />

## Configuration

Create a custom configuration file `infra-test-values.yaml`:

```yaml
image:
  # -- The image registry
  registry: docker.io
  # -- The image repository
  repository: greptime/greptime-tool
  # -- The image tag
  tag: "20260521-c19a702"
  # -- The image pull secrets
  pullSecrets: []

# -- Configure to the tests
case:
  disk:
    enabled: true
    storageClass: null
    size: 20Gi

  cpu:
    enabled: true

  rds:
    enabled: true
    host: "your-rds-host"
    port: 3306
    database: "test"
    username: "your-rds-username"
    password: "your-rds-password"

  s3:
    enabled: true
    bucket: "bucket-name"
    region: "s3-region"
    accessKeyID: "your-access-key-id"
    secretAccessKey: "your-secret-access-key"

  kafka:
    enabled: true
    endpoint: "your-kafka-endpoint"
```

## Installation

Install with custom configuration:

```bash
helm upgrade --install greptimedb-infra-test greptime/greptimedb-infra-test \
  --values infra-test-values.yaml \
  -n default
```

## View Test Results

The testing tool runs as a Kubernetes job, with results output in the pod logs:

```bash
kubectl get pod -n default
```

<details>
  <summary>Expected output</summary>
```bash
NAMESPACE   NAME                             READY   STATUS      RESTARTS   AGE
default     greptimedb-infra-test-n7z74      0/1     Completed   0          10m
```
</details>

```bash
kubectl logs greptimedb-infra-test-n7z74 -n default
```

<details>
  <summary>Example output, shortened</summary>
```bash
================== Starting testing... ==================

================== Disk tests ==================
================== Running full I/O test ==================
read: IOPS=48.2k, BW=188MiB/s (198MB/s)(11.1GiB/60436msec)
write: IOPS=34.0k, BW=133MiB/s (139MB/s)(8021MiB/60436msec); 0 zone resets
================== Running mixed read/write test ==================
read: IOPS=42.5k, BW=2657MiB/s (2786MB/s)(4092MiB/1540msec)
write: IOPS=42.6k, BW=2662MiB/s (2792MB/s)(4100MiB/1540msec); 0 zone resets

================== CPU tests ==================
Architecture:                         aarch64
CPU(s):                               6

================== PostgreSQL Tests ==================
✓ Connection successful
Query 1: 62.14ms
Average: .05ms per insert
Throughput: 34238 rows/sec
SELECT with condition (id < 1000): 30.32ms
Spawned 20 concurrent connections (all completed)
================== PostgreSQL tests completed ==================

================== Upload time: 22 seconds ==================
================== Download time: 1 seconds ==================
================== S3 test passed ==================
MD5 checksum: 29022c552b0f81a9c89f6ff676a5c102

================== Kafka test ==================
Produce time: 1 seconds
Successfully consumed 23 messages

================== All tests completed! ==================
```
</details>

Check the following lines in the full log:

| Test | Lines to check |
| --- | --- |
| Disk | `IOPS`, `BW`, and the `99.00th` latency under `clat percentiles` for reads and writes |
| Database | `Connection successful`, query latency, and insert throughput |
| S3 | `Upload time`, `Download time`, and `S3 test passed` |
| Kafka | `Produce time` and `Successfully consumed` |
| All | `All tests completed!` at the end of the log |
