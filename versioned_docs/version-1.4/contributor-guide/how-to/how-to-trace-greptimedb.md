---
keywords: [tracing, distributed tracing, trace_id, RPC, instrument, span, runtime]
description: How to instrument GreptimeDB code with the tracing crate, and how to pass the tracing context across RPCs and async runtimes.
---

# How to trace GreptimeDB

GreptimeDB is instrumented with the Rust [`tracing`](https://docs.rs/tracing/latest/tracing/) crate. Spans are connected across nodes and async runtimes only if the tracing context is passed along. This page shows how to instrument a function and how to pass the context.

To export the traces of a running instance, see [Tracing](/user-guide/deployments-administration/monitoring/tracing.md).

## Use `tracing::instrument` to instrument the code

Add the `instrument` macro to a function to create a span for each call. By default, the macro records every argument with its `Debug` output. Use `skip_all` to leave the arguments out, and `fields` to record the ones that help identify the call:

```rust
#[tracing::instrument(skip_all, fields(region_id = %region_id))]
async fn handle_region(region_id: RegionId, request: RegionRequest) {
    // ...
}
```

## Pass tracing context in RPC call

`tracing` does not carry a context over the network, so GreptimeDB sends it in the RPC header, in the [W3C Trace Context](https://www.w3.org/TR/trace-context/) format. [`TracingContext`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/common/telemetry/src/tracing_context.rs) provides the conversions.

The sender writes the context of the current span to the header:

```rust
let request = RegionRequest {
    header: Some(RegionRequestHeader {
        tracing_context: TracingContext::from_current_span().to_w3c(),
        ..Default::default()
    }),
    body: Some(region_request::Body::Alter(request)),
};
```

The receiver decodes the context and attaches its first span to it:

```rust
let tracing_context = request
    .header
    .as_ref()
    .map(|h| TracingContext::from_w3c(&h.tracing_context))
    .unwrap_or_default();
let result = self
    .handle_read(request)
    .trace(tracing_context.attach(info_span!("RegionServer::handle_read")))
    .await?;
```

## Define tracing context in RPC

The `tracing_context` field is defined in the header of each protocol. When you add a protocol, include the field in its header.

| Communication | Header |
| --- | --- |
| Frontend and Datanode | [`RegionRequestHeader`](https://github.com/GreptimeTeam/greptime-proto/blob/main/proto/greptime/v1/region/server.proto) |
| Metasrv and its clients | [`RequestHeader`](https://github.com/GreptimeTeam/greptime-proto/blob/main/proto/greptime/v1/meta/common.proto) |
| Clients and Frontend | [`RequestHeader`](https://github.com/GreptimeTeam/greptime-proto/blob/main/proto/greptime/v1/common.proto) |

## Code instrument across runtime

Spans nest automatically within one task. A task spawned on a runtime starts without a parent span. Get the context before you spawn the task, and attach the new span to it:

```rust
let tracing_context = TracingContext::from_current_span();
let handle = runtime.spawn(async move {
    handler
        .handle(query)
        .trace(tracing_context.attach(info_span!("handle_query")))
        .await
});
```
