---
keywords: [tracing, 分布式追踪, tracing 上下文, RPC 调用, 代码埋点]
description: 介绍如何使用 tracing 库为 GreptimeDB 代码埋点，以及如何在 RPC 和异步 runtime 之间传递 tracing 上下文。
---

# How to trace GreptimeDB

GreptimeDB 使用 Rust 的 [`tracing`](https://docs.rs/tracing/latest/tracing/) 库埋点。只有传递了 tracing 上下文，不同节点和异步 runtime 中的 span 才能连接起来。本页说明如何为函数埋点，以及如何传递上下文。

如需导出运行中实例的链路数据，参见[链路追踪](/user-guide/deployments-administration/monitoring/tracing.md)。

## 使用 `tracing::instrument` 对监测代码进行埋点

在函数上添加 `instrument` 宏，每次调用都会创建一个 span。宏默认以 `Debug` 格式记录所有参数。使用 `skip_all` 跳过参数，再用 `fields` 记录有助于定位问题的字段：

```rust
#[tracing::instrument(skip_all, fields(region_id = %region_id))]
async fn handle_region(region_id: RegionId, request: RegionRequest) {
    // ...
}
```

## 在 RPC 调用中传递 tracing 上下文

`tracing` 不会通过网络传递上下文，因此 GreptimeDB 按照 [W3C Trace Context](https://www.w3.org/TR/trace-context/) 格式把它放在 RPC header 中。[`TracingContext`](https://github.com/GreptimeTeam/greptimedb/blob/main/src/common/telemetry/src/tracing_context.rs) 提供相应的转换方法。

发送方把当前 span 的上下文写入 header：

```rust
let request = RegionRequest {
    header: Some(RegionRequestHeader {
        tracing_context: TracingContext::from_current_span().to_w3c(),
        ..Default::default()
    }),
    body: Some(region_request::Body::Alter(request)),
};
```

接收方解码上下文，并把自己的第一个 span 附加到该上下文：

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

## 在 RPC 中定义 tracing 上下文

各协议的 header 都定义了 `tracing_context` 字段。新增协议时，也要在 header 中包含该字段。

| 通信双方 | Header |
| --- | --- |
| Frontend 与 Datanode | [`RegionRequestHeader`](https://github.com/GreptimeTeam/greptime-proto/blob/main/proto/greptime/v1/region/server.proto) |
| Metasrv 与其客户端 | [`RequestHeader`](https://github.com/GreptimeTeam/greptime-proto/blob/main/proto/greptime/v1/meta/common.proto) |
| 客户端与 Frontend | [`RequestHeader`](https://github.com/GreptimeTeam/greptime-proto/blob/main/proto/greptime/v1/common.proto) |

## 跨越 runtime 的代码埋点

同一个任务内的 span 会自动嵌套。通过 runtime 启动的新任务没有父 span，因此需要在启动前获取上下文，再把新的 span 附加到该上下文：

```rust
let tracing_context = TracingContext::from_current_span();
let handle = runtime.spawn(async move {
    handler
        .handle(query)
        .trace(tracing_context.attach(info_span!("handle_query")))
        .await
});
```
