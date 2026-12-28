---
keywords: [Kubernetes 部署, GreptimeDB 基础环境, 测试，工具]
description: 在 Kubernetes 上部署 GreptimeDB 基础环境测试工具。
---

# 部署 GreptimeDB 环境测试

在该指南中，你将学会如何在 Kubernetes 上部署 GreptimeDB 基础环境测试工具。

import PreKindHelm from './_pre_kind_helm.mdx';

<PreKindHelm />

## 配置

创建自定义配置文件 `infra-test-values.yaml`:

```yaml
image:
  # -- The image registry
  registry: greptime-registry.cn-hangzhou.cr.aliyuncs.com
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

## 安装

使用自定义配置安装:

```bash
helm upgrade --install greptimedb-infra-test greptime/greptimedb-infra-test \
  --values infra-test-values.yaml \
  -n default
```

## 查看测试结果

测试工具以 kubernetes job 方式运行，结果输出在 pod 日志中:

```bash
kubectl get pod -n default
```

<details>
  <summary>期望输出</summary>
```bash
NAMESPACE   NAME                             READY   STATUS      RESTARTS   AGE
default     greptimedb-infra-test-n7z74      0/1     Completed   0          10m
```
</details>

```bash
kubectl logs greptimedb-infra-test-n7z74 -n default
```

<details>
  <summary>示例输出（节选）</summary>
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

在完整日志中检查以下内容：

| 测试项 | 检查内容 |
| --- | --- |
| 磁盘 | 读写的 `IOPS`、`BW`，以及 `clat percentiles` 下的 `99.00th` 延迟 |
| 数据库 | `Connection successful`、查询延迟和插入吞吐 |
| S3 | `Upload time`、`Download time` 和 `S3 test passed` |
| Kafka | `Produce time` 和 `Successfully consumed` |
| 全部 | 日志末尾的 `All tests completed!` |
