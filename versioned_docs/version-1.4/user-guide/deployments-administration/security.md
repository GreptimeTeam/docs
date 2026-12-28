---
keywords: [security, TLS, authentication, network ports, NetworkPolicy, tenant isolation, access control]
description: Security overview for GreptimeDB deployments, covering authentication, TLS, exposed ports and their protection, and tenant isolation options.
---

# Security

This page lists the controls that protect a GreptimeDB deployment: authentication, TLS, network access to each port, browser access, the user that runs the process, and tenant isolation. A fresh installation accepts connections without authentication, and the default listen addresses are on `127.0.0.1`. Docker deployments and Helm charts listen on all interfaces, so configure the controls on this page before you expose a port.

## Checklist

1. Enable authentication on Frontend or Standalone.
2. Expose only the public ports: MySQL `4002`, PostgreSQL `4003`, gRPC `4001`, and the public HTTP API server `4006`. With the `greptimedb-cluster` and `greptimedb-standalone` Helm charts, the Service exposes this server on port `4000`.
3. Use TLS for all traffic that leaves the private network.
4. Restrict the internal ports with a firewall or a NetworkPolicy.
5. Store passwords, certificates, and object storage credentials in Secrets, or use workload identity for object storage.
6. Limit [browser access](#browser-access) to the origins that need it, and [run as a non-root user](#run-as-a-non-root-user).
7. Set [`http.body_limit` and `max_in_flight_write_bytes`](/user-guide/deployments-administration/configuration.md) for your workload, and review the rules for [SQL access to local files](/user-guide/deployments-administration/migrate-local-sql-file-access.md).

## Authentication

Authentication is configured with a user provider on Frontend or Standalone and applies to the MySQL, PostgreSQL, gRPC, and HTTP protocols.

| User provider | Edition | Use it for |
| --- | --- | --- |
| [`static_user_provider`](/user-guide/deployments-administration/authentication/static.md) | Open source | Users from a file or the command line, with read-write, read-only, or write-only permission |
| [`watch_file_user_provider`](/user-guide/deployments-administration/authentication/static.md#dynamic-file-reloading) | Open source | The same file format. Changes take effect without a restart |
| [LDAP](/enterprise/deployments-administration/authentication.md) and [built-in user management](/enterprise/user.md) | Enterprise | Users from a central directory, or users with access control on databases and tables |

Create one user for each application and give it the smallest permission mode it needs. For example, use `wo` for collectors and `ro` for dashboards. Store [password verifiers](/user-guide/deployments-administration/authentication/static.md#generating-password-verifiers) in the file instead of plaintext passwords.

## Ports

The table lists the default ports. With authentication enabled, the ports in the first group require credentials.

### Ports for clients

| Port | Component | Protocol | Protection |
| --- | --- | --- | --- |
| `4006` | Frontend, Standalone | Public HTTP API server: `/v1` APIs and `/dashboard` | Authentication on `/v1`, HTTPS at a load balancer or Ingress. The server is [disabled by default](/reference/http-endpoints.md) in the binary and enabled in the `greptimedb-cluster` and `greptimedb-standalone` Helm charts |
| `4001` | Frontend, Standalone | gRPC | Authentication, `grpc.tls` |
| `4002` | Frontend, Standalone | MySQL | Authentication, `mysql.tls` |
| `4003` | Frontend, Standalone | PostgreSQL | Authentication, `postgres.tls` |

With both Helm charts, port `4000` of the Kubernetes Service forwards to the public HTTP API server. The other HTTP endpoints are reachable only on the Pod port `4000`.

### Ports for operators and internal traffic

Allow access only from cluster components, monitoring systems, and administrators.

| Port | Component | Protocol | What it serves |
| --- | --- | --- | --- |
| `4000` | Frontend, Standalone | HTTP | All `/v1` APIs, and `/metrics`, `/config`, `/health`, and `/status`, which do not require credentials |
| `4010` | Frontend | gRPC | Internal port of the cluster. Allow access only from cluster components |
| `4000` | Metasrv | HTTP | `/admin/*`: maintenance mode, recovery mode, and other cluster operations. Anonymous access by default |
| `3002` | Metasrv | gRPC | Heartbeats and metadata requests from the other components |
| `4001` | Datanode, Flownode | gRPC | Region and Flow requests from the other components |
| `4000` | Datanode, Flownode | HTTP | Metrics and health checks |

Without GreptimeDB Operator, you can also set a `user_provider` on Metasrv, which then requires credentials for all `/admin/*` requests. See [Metasrv configuration](/user-guide/deployments-administration/configuration/metasrv.md). With GreptimeDB Operator, use a NetworkPolicy instead: the Operator calls the maintenance API without credentials.

### Restrict internal ports on Kubernetes

The following policies apply to a cluster named `mycluster`. The first policy allows traffic to Metasrv, Datanode, and Flownode only from the namespace of the cluster, from the Operator, and from Prometheus. The second policy applies to Frontend: it opens the client ports to all sources, port `4000` to the namespace of the cluster and Prometheus, and port `4010` to the cluster components. Replace the namespace names with your own, and use a network plugin that enforces NetworkPolicy.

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

In this example, the Operator runs in the `greptimedb-admin` namespace and Prometheus runs in `monitoring`. If the Operator cannot reach Metasrv on port `4000`, it cannot turn on maintenance mode during an upgrade.

## TLS

| Traffic | How to encrypt it |
| --- | --- |
| MySQL and PostgreSQL clients | Set [`mysql.tls` and `postgres.tls`](/user-guide/deployments-administration/configuration/protocols.md). With `watch = true`, a renewed certificate is loaded without a restart |
| gRPC clients | Set [`grpc.tls`](/user-guide/deployments-administration/configuration/protocols.md) with `mode = "require"`. Restart the process after you renew the certificate |
| HTTP clients | Terminate HTTPS at a load balancer or an Ingress, or set [`http.tls`](/user-guide/deployments-administration/configuration/protocols.md#http-tls) |
| Metasrv to the metadata storage | Set `backend_tls` in the [Metasrv configuration](/user-guide/deployments-administration/configuration/metasrv.md) |
| Metasrv and Datanode to Kafka | Set [`wal.tls`](/user-guide/deployments-administration/wal/remote-wal/configuration.md#tls), or `remoteWal.kafka.tls` in the Helm chart |
| Datanode to object storage | HTTPS, with the endpoint of the provider |

The TLS mode decides whether plaintext connections are accepted on the MySQL and PostgreSQL ports:

- `require`: the server rejects clients that do not use TLS.
- `prefer`: the server accepts both TLS and plaintext connections. Use it while you migrate clients to TLS.

`frontend.tls.secretName` in the `greptimedb-cluster` Helm chart sets the mode to `prefer`. In this mode, gRPC and HTTP remain plaintext. To require TLS, mount the certificate and set `mode = "require"` for each protocol in `frontend.configData`, and leave `frontend.tls` unset, because it overrides the mode in `configData`.

The TLS settings of the HTTP and gRPC servers encrypt traffic and do not verify client certificates. If clients must authenticate with a certificate, verify it at a reverse proxy or an Ingress.

Do not set `http.tls` through `configData` when the Pods are managed by the Operator. The health probes use plain HTTP and would fail.

## Browser access

By default, the HTTP server answers cross-origin requests from any origin. Enable authentication first, so that these requests need credentials. Then set `http.enable_cors` and `http.cors_allowed_origins` for the HTTP ports that browsers can reach:

- If no web page on another origin calls the HTTP API, turn CORS off:

  ```toml
  [http]
  enable_cors = false
  ```

- If your web application calls the HTTP API directly, list its origins:

  ```toml
  [http]
  enable_cors = true
  cors_allowed_origins = ["https://app.example.com"]
  ```

The dashboard at `/dashboard` uses the same origin as the API and works with CORS turned off. gRPC-Web has its own [`grpc.enable_cors`](/user-guide/deployments-administration/configuration.md#protocol-options) option, which is off by default.

## Run as a non-root user

The container image runs as root by default. To use another user, set the user ID together with a data directory that this user can write to. The following values apply to Metasrv, Frontend, Datanode, and Flownode in the `greptimedb-cluster` Helm chart. `fsGroup` gives the user access to the mounted volumes:

```yaml
base:
  podTemplate:
    securityContext:
      runAsNonRoot: true
      runAsUser: 1000
      runAsGroup: 1000
      fsGroup: 1000
```

If `monitoring.enabled` is `true`, set the same fields under `monitoring.standalone.base.securityContext` for the monitoring instance.

In the `greptimedb-standalone` chart, set the same fields under `podSecurityContext`. In Docker, pass `--user` and mount a data directory that the user owns. Test the change on a copy of the data before you apply it to a deployment that has run as root, because its existing files belong to root.

## Tenant isolation

| Option | Isolation | Use it when |
| --- | --- | --- |
| Tenant column in shared tables | The application adds the tenant filter to every query | Many small tenants share one application. Put the tenant column in the primary key or the partition rule so that queries read only the data of one tenant |
| Database per tenant | Separate tables, TTL, and database options for each tenant. The application or gateway selects the database | Tenants need different schemas or retention |
| [Frontend groups](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md) | Separate Frontend resources for each group of clients | Ingestion and queries, or two groups of users, must not compete for Frontend resources |
| Standalone or cluster per tenant | Separate processes, credentials, and storage | Tenants connect to the database directly, or require separate storage |
| [GreptimeDB Enterprise access control](/enterprise/user.md) | Privileges on databases and tables for each user | Tenants connect directly to a shared cluster |

The permission modes of the open-source user providers apply to the whole instance. If users of different tenants need their own database accounts, use separate deployments or GreptimeDB Enterprise.

## Audit and rotate

- Alert on failed logins with the `GreptimeDBAuthFailures` [alert rule](/user-guide/deployments-administration/monitoring/alerts.md#requests).
- Use `watch_file_user_provider` to rotate passwords without a restart.
- Back up metadata snapshots and exported data to a location with restricted access.
