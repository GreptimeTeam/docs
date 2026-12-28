---
keywords: [安全, TLS, 鉴权, 网络端口, NetworkPolicy, 租户隔离, 访问控制]
description: GreptimeDB 部署的安全概览，包括鉴权、TLS、各端口及其保护方式，以及租户隔离方案。
---

# 安全

本文列出保护 GreptimeDB 部署的各项措施：鉴权、TLS、各端口的网络访问控制、浏览器访问、运行用户和租户隔离。GreptimeDB 默认不启用鉴权，默认监听地址为 `127.0.0.1`。Docker 部署和 Helm Chart 会监听所有网络接口，对外开放端口之前请先完成本文中的配置。

## 检查清单

1. 在 Frontend 或单机版上启用鉴权。
2. 只对外开放以下端口：MySQL `4002`、PostgreSQL `4003`、gRPC `4001` 和公共 HTTP API Server `4006`。使用 `greptimedb-cluster` 或 `greptimedb-standalone` Helm Chart 时，Service 通过 `4000` 端口提供该服务。
3. 离开内网的流量全部使用 TLS。
4. 使用防火墙或 NetworkPolicy 限制内部端口的访问来源。
5. 将密码、证书和对象存储凭证存放在 Secret 中，访问对象存储时也可以使用工作负载身份（workload identity）。
6. 只允许需要的源进行[浏览器访问](#浏览器访问)，并[使用非 root 用户运行](#使用非-root-用户运行)。
7. 根据负载设置 [`http.body_limit` 和 `max_in_flight_write_bytes`](/user-guide/deployments-administration/configuration.md)，并了解 [SQL 访问本地文件](/user-guide/deployments-administration/migrate-local-sql-file-access.md)的规则。

## 鉴权

鉴权通过 Frontend 或单机版上的 user provider 配置，对 MySQL、PostgreSQL、gRPC 和 HTTP 协议生效。

| User provider | 版本 | 用途 |
| --- | --- | --- |
| [`static_user_provider`](/user-guide/deployments-administration/authentication/static.md) | 开源版 | 从文件或命令行读取用户，支持读写、只读和只写权限 |
| [`watch_file_user_provider`](/user-guide/deployments-administration/authentication/static.md#动态文件重载) | 开源版 | 使用相同的文件格式，修改后无需重启即可生效 |
| [LDAP](/enterprise/deployments-administration/authentication.md) 和[内置用户管理](/enterprise/user.md) | 企业版 | 从统一目录获取用户，或管理具有库表级访问控制的用户 |

为每个应用创建独立用户，并授予所需的最小权限。例如，采集端使用 `wo`，仪表盘使用 `ro`。文件中保存[密码 Verifier](/user-guide/deployments-administration/authentication/static.md#生成密码-verifier)，而不是明文密码。

## 端口

下表列出默认端口。启用鉴权后，访问第一组端口需要提供凭证。

### 面向客户端的端口

| 端口 | 组件 | 协议 | 保护方式 |
| --- | --- | --- | --- |
| `4006` | Frontend、单机版 | 公共 HTTP API Server，提供 `/v1` API 和 `/dashboard` | `/v1` 支持鉴权，在负载均衡器或 Ingress 上使用 HTTPS。直接运行二进制时[默认关闭](/reference/http-endpoints.md)，`greptimedb-cluster` 和 `greptimedb-standalone` Helm Chart 默认开启 |
| `4001` | Frontend、单机版 | gRPC | 鉴权、`grpc.tls` |
| `4002` | Frontend、单机版 | MySQL | 鉴权、`mysql.tls` |
| `4003` | Frontend、单机版 | PostgreSQL | 鉴权、`postgres.tls` |

使用这两个 Helm Chart 部署时，Kubernetes Service 的 `4000` 端口会转发到公共 HTTP API Server。其他 HTTP 端点只能通过 Pod 的 `4000` 端口访问。

### 面向运维和内部流量的端口

只允许集群组件、监控系统和管理员访问以下端口。

| 端口 | 组件 | 协议 | 提供的服务 |
| --- | --- | --- | --- |
| `4000` | Frontend、单机版 | HTTP | 全部 `/v1` API，以及不需要凭证的 `/metrics`、`/config`、`/health` 和 `/status` |
| `4010` | Frontend | gRPC | 集群内部端口，只允许集群内组件访问 |
| `4000` | Metasrv | HTTP | `/admin/*`，包括维护模式、恢复模式等集群操作，默认允许匿名访问 |
| `3002` | Metasrv | gRPC | 其他组件的心跳和元数据请求 |
| `4001` | Datanode、Flownode | gRPC | 其他组件的 Region 和 Flow 请求 |
| `4000` | Datanode、Flownode | HTTP | 指标和健康检查 |

不使用 GreptimeDB Operator 时，还可以在 Metasrv 上设置 `user_provider`，此后所有 `/admin/*` 请求都需要凭证，参见 [Metasrv 配置](/user-guide/deployments-administration/configuration/metasrv.md)。使用 Operator 时请改用 NetworkPolicy，因为 Operator 调用维护模式 API 时不携带凭证。

### 在 Kubernetes 上限制内部端口

以下策略适用于名为 `mycluster` 的集群。第一条策略只允许集群所在命名空间、Operator 和 Prometheus 访问 Metasrv、Datanode 和 Flownode。第二条策略用于 Frontend：客户端端口对所有来源开放，`4000` 端口只对集群所在命名空间和 Prometheus 开放，`4010` 端口只对集群组件开放。请替换其中的命名空间名称，并使用支持 NetworkPolicy 的网络插件。

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: mycluster-internal
  namespace: greptimedb
spec:
  podSelector:
    matchExpressions:
      - key: app.greptime.io/component
        operator: In
        values:
          - mycluster-meta
          - mycluster-datanode
          - mycluster-flownode
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector: {}
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: greptimedb-admin
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: monitoring
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: mycluster-frontend
  namespace: greptimedb
spec:
  podSelector:
    matchLabels:
      app.greptime.io/component: mycluster-frontend
  policyTypes:
    - Ingress
  ingress:
    - ports:
        - port: 4001
        - port: 4002
        - port: 4003
        - port: 4006
    - from:
        - podSelector: {}
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: monitoring
      ports:
        - port: 4000
    - from:
        - podSelector:
            matchExpressions:
              - key: app.greptime.io/component
                operator: In
                values:
                  - mycluster-frontend
                  - mycluster-meta
                  - mycluster-datanode
                  - mycluster-flownode
      ports:
        - port: 4010
```

本示例中，Operator 运行在 `greptimedb-admin` 命名空间，Prometheus 运行在 `monitoring` 命名空间。如果 Operator 无法访问 Metasrv 的 `4000` 端口，升级时就无法开启维护模式。

## TLS

| 流量 | 加密方式 |
| --- | --- |
| MySQL 和 PostgreSQL 客户端 | 设置 [`mysql.tls` 和 `postgres.tls`](/user-guide/deployments-administration/configuration/protocols.md)。`watch = true` 时，证书更新后无需重启 |
| gRPC 客户端 | 设置 [`grpc.tls`](/user-guide/deployments-administration/configuration/protocols.md)，`mode` 设为 `"require"`。更新证书后需要重启进程 |
| HTTP 客户端 | 在负载均衡器或 Ingress 上终止 HTTPS，或设置 [`http.tls`](/user-guide/deployments-administration/configuration/protocols.md#http-tls) |
| Metasrv 到元数据存储 | 在 [Metasrv 配置](/user-guide/deployments-administration/configuration/metasrv.md)中设置 `backend_tls` |
| Metasrv 和 Datanode 到 Kafka | 设置 [`wal.tls`](/user-guide/deployments-administration/wal/remote-wal/configuration.md#tls)，或 Helm Chart 中的 `remoteWal.kafka.tls` |
| Datanode 到对象存储 | 使用云厂商的 HTTPS endpoint |

MySQL 和 PostgreSQL 端口是否接受明文连接，由 TLS 的 `mode` 决定：

- `require`：拒绝不使用 TLS 的客户端。
- `prefer`：同时接受 TLS 和明文连接，适合在客户端迁移到 TLS 期间使用。

`greptimedb-cluster` Helm Chart 的 `frontend.tls.secretName` 会将模式设置为 `prefer`，此时 gRPC 和 HTTP 仍使用明文。如需强制使用 TLS，挂载证书，在 `frontend.configData` 中为每个协议设置 `mode = "require"`，并且不要设置 `frontend.tls`，因为它会覆盖 `configData` 中的模式。

HTTP 和 gRPC 服务的 TLS 配置用于加密流量，不校验客户端证书。如果客户端需要使用证书认证，请在反向代理或 Ingress 上校验。

由 Operator 管理 Pod 时，不要通过 `configData` 设置 `http.tls`。健康检查使用明文 HTTP，启用后探针会失败。

## 浏览器访问

HTTP 服务默认响应来自任意源的跨域请求。请先启用鉴权，使这些请求必须携带凭证，再为浏览器可以访问的 HTTP 端口设置 `http.enable_cors` 和 `http.cors_allowed_origins`：

- 没有其他源的网页调用 HTTP API 时，关闭 CORS：

  ```toml
  [http]
  enable_cors = false
  ```

- Web 应用直接调用 HTTP API 时，列出允许的源：

  ```toml
  [http]
  enable_cors = true
  cors_allowed_origins = ["https://app.example.com"]
  ```

`/dashboard` 与 API 同源，关闭 CORS 后仍可使用。gRPC-Web 由单独的 [`grpc.enable_cors`](/user-guide/deployments-administration/configuration.md#协议选项) 控制，默认关闭。

## 使用非 root 用户运行

容器镜像默认以 root 用户运行。改用其他用户时，除了设置用户 ID，还要确保该用户可以写入数据目录。以下配置适用于 `greptimedb-cluster` Helm Chart 中的 Metasrv、Frontend、Datanode 和 Flownode，其中 `fsGroup` 使该用户可以访问挂载的卷：

```yaml
base:
  podTemplate:
    securityContext:
      runAsNonRoot: true
      runAsUser: 1000
      runAsGroup: 1000
      fsGroup: 1000
```

`monitoring.enabled` 为 `true` 时，监控实例需要在 `monitoring.standalone.base.securityContext` 下设置相同的字段。

使用 `greptimedb-standalone` Chart 时，在 `podSecurityContext` 下设置相同的字段。使用 Docker 时，通过 `--user` 指定用户，并挂载该用户拥有的数据目录。如果现有部署以 root 运行，已有文件属于 root，请先在数据副本上测试，再修改该部署。

## 租户隔离

| 方案 | 隔离方式 | 适用场景 |
| --- | --- | --- |
| 共享表 + 租户列 | 由应用为每个查询添加租户过滤条件 | 大量小租户共用一个应用。将租户列放入主键或分区规则，查询只需读取单个租户的数据 |
| 每个租户一个数据库 | 每个租户有独立的表、TTL 和数据库选项，由应用或网关选择数据库 | 租户的表结构或保留时间不同 |
| [Frontend 分组](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md) | 每组客户端使用独立的 Frontend 资源 | 写入和查询，或两组用户之间，需要避免争抢 Frontend 资源 |
| 每个租户一个单机版或集群 | 进程、凭证和存储完全独立 | 租户直接连接数据库，或要求独立存储 |
| [GreptimeDB 企业版访问控制](/enterprise/user.md) | 为每个用户授予数据库和表级别的权限 | 租户直接连接共享集群 |

开源版 user provider 的权限模式作用于整个实例。如果不同租户的用户需要各自的数据库账号，请使用独立部署或 GreptimeDB 企业版。

## 审计和轮换

- 使用 `GreptimeDBAuthFailures` [告警规则](/user-guide/deployments-administration/monitoring/alerts.md#请求)监控登录失败。
- 使用 `watch_file_user_provider` 轮换密码，无需重启。
- 将元数据快照和导出的数据存放在限制访问的位置。
