---
keywords: [Kubernetes 部署, MinIO, 对象存储, Helm Chart, 监控集成, 分布式存储]
description: 在 Kubernetes 上使用 Helm Chart 部署 MinIO 分布式对象存储集群的指南，包括安装、验证、Bucket 创建和监控集成步骤。
---

# 部署 MinIO 集群

在该指南中，你将学会如何使用 Helm Chart 在 Kubernetes 上部署 MinIO 集群。

:::note
MinIO 的[开源仓库](https://github.com/minio/minio)已归档，处于只读状态。新部署请使用云对象存储服务或 [RustFS](/user-guide/deployments-administration/rustfs-object-storage.md)。
:::

## 前置依赖

- Kubernetes >= v1.18.0
- [kubectl](https://kubernetes.io/docs/tasks/tools/install-kubectl/) >= v1.18.0
- [Helm](https://helm.sh/docs/intro/install/) >= v3.0.0

## 配置管理

在安装之前，你需要创建一个 `minio-values.yaml` 配置文件。请根据你的 Kubernetes 环境调整以下配置：

```yaml
global:
  security:
    allowInsecureImages: true

image:
  registry: greptime-registry.cn-hangzhou.cr.aliyuncs.com
  repository: greptime/minio
  tag: 2025.4.22-debian-12-r1

resources:
  requests:
    cpu: 500m
    memory: 500Mi
  limits:
    cpu: '2'
    memory: 2Gi

extraEnvVars:
  - name: MINIO_REGION
    value: "ap-southeast-1"

statefulset:
  replicaCount: 4

mode: distributed

persistence:
  storageClass: null
  size: 100Gi
```

这里没有写入 root 凭证。Helm 读取 values 文件时只当作普通 YAML，不会展开 shell 变量，`${MINIO_ROOT_USER}` 会被当作字面量写进配置。

凭证改用 Secret 保存，再让 chart 引用。密码不要走 `--set-string`：Helm 会对该值按逗号分段，密码中含逗号就会解析失败，在 shell 层加引号也无济于事。

```bash
kubectl create namespace minio
kubectl -n minio create secret generic minio-root-credentials \
  --from-literal=root-user="$MINIO_ROOT_USER" \
  --from-literal=root-password="$MINIO_ROOT_PASSWORD"
```

然后在 `minio-values.yaml` 中引用：

```yaml
auth:
  existingSecret: minio-root-credentials
  rootUserSecretKey: root-user
  rootPasswordSecretKey: root-password
```

root 凭证用于管理 MinIO 和登录控制台，GreptimeDB 并不使用。GreptimeDB 连接时用的是[生成 Access Key](#生成-access-key) 一节中单独创建的 Access Key，可以为其单独设置权限策略。

## 安装 MinIO 集群

在 minio 命名空间中安装 MinIO 集群：

```bash
helm upgrade \
  --install minio oci://greptime-registry.cn-hangzhou.cr.aliyuncs.com/charts/minio \
  --create-namespace \
  --version 16.0.10 \
  -n minio --values minio-values.yaml
```

<details>
  <summary>预期输出</summary>

```bash
Release "minio" does not exist. Installing it now.
Pulled: greptime-registry.cn-hangzhou.cr.aliyuncs.com/charts/minio:16.0.10
Digest: sha256:96e220fd7cf1596879a243453b39c96a95d34f0005fdd452da3d094a7b386eb4
NAME: minio
LAST DEPLOYED: Tue May 12 17:21:30 2026
NAMESPACE: minio
STATUS: deployed
REVISION: 1
TEST SUITE: None
NOTES:
CHART NAME: minio
CHART VERSION: 16.0.10
APP VERSION: 2025.4.22

Did you know there are enterprise versions of the Bitnami catalog? For enhanced secure software supply chain features, unlimited pulls from Docker, LTS support, or application customization, see Bitnami Premium or Tanzu Application Catalog. See https://www.arrow.com/globalecs/na/vendors/bitnami for more information.

** Please be patient while the chart is being deployed **

MinIO&reg; can be accessed via port 9000 on the following DNS name from within your cluster:

minio.minio.svc.cluster.local

To get your credentials run:

export ROOT_USER=$(kubectl get secret --namespace minio minio -o jsonpath="{.data.root-user}" | base64 -d)
export ROOT_PASSWORD=$(kubectl get secret --namespace minio minio -o jsonpath="{.data.root-password}" | base64 -d)

To connect to your MinIO&reg; server using a client:

- Run a MinIO&reg; Client pod and append the desired command (e.g. 'admin info'):

  kubectl run --namespace minio minio-client \
  --rm --tty -i --restart='Never' \
  --env MINIO_SERVER_ROOT_USER=$ROOT_USER \
  --env MINIO_SERVER_ROOT_PASSWORD=$ROOT_PASSWORD \
  --env MINIO_SERVER_HOST=minio \
  --image docker.io/bitnami/minio-client:2025.4.16-debian-12-r1 -- admin info minio

To access the MinIO&reg; web UI:

- Get the MinIO&reg; URL:

  echo "MinIO&reg; web URL: http://127.0.0.1:9001/minio"
  kubectl port-forward --namespace minio svc/minio 9001:9001

Substituted images detected:
- greptime-registry.cn-hangzhou.cr.aliyuncs.com/greptime/minio:2025.4.22-debian-12-r1

```
</details>

## 验证 MinIO 集群安装

检查 MinIO Pod 的状态：

```bash
kubectl get pod -n minio
```

<details>
  <summary>预期输出</summary>
```bash
NAME      READY   STATUS    RESTARTS   AGE
minio-0   1/1     Running   0          30s
minio-1   1/1     Running   0          30s
minio-2   1/1     Running   0          30s
minio-3   1/1     Running   0          30s
```
</details>

# 创建 Bucket 和 Access Key

## 访问 MinIO 控制台

1. 首先需要将 MinIO 控制台服务暴露出来，你可以使用 `kubectl port-forward` 命令：

```bash
kubectl port-forward -n minio svc/minio 9001:9001
```

2. 打开浏览器访问 http://localhost:9001/login

3. 使用 `minio-root-credentials` Secret 中保存的 root 凭证登录。

![MinIO login](/minio-login-page.png)

## 创建 Bucket

登录 MinIO 控制台后，按照以下步骤创建 Bucket：

1. 点击左侧菜单栏的 "Buckets"
2. 点击 "Create Bucket" 按钮
3. 输入 Bucket 名称，例如：`greptimedb-bucket`
4. 点击 "Create Bucket" 确认创建

![MinIO create bucket step 1](/minio-create-bucket-1.png)

![MinIO create bucket step 2](/minio-create-bucket-2.png)

## 生成 Access Key

1. 点击左侧菜单栏的 "Access Keys"
2. 点击 "Create Access Key" 按钮
3. 可选：设置权限策略
4. 点击 "Create" 生成 Access Key 和 Secret Key

![MinIO create access key step 1](/minio-create-access-key-1.png)

![MinIO create access key step 2](/minio-create-access-key-2.png)

:::warning
⚠️ 重要：请妥善保存以下信息，在部署 GreptimeDB 时会用到。
- Bucket 名称：greptimedb-bucket
- Region：ap-southeast-1
- MinIO Endpoint：`http://minio.minio:9000`
- Access Key：创建时生成的 Access Key
- Secret Key：创建时生成的 Secret Key
:::

# 配置 GreptimeDB 使用 MinIO

在部署 GreptimeDB 集群时，可以通过以下配置使用 MinIO 作为后端存储：

```yaml
objectStorage:
  credentials:
    accessKeyId: "<your-access-key>"
    secretAccessKey: "<your-secret-key>"
  s3:
    bucket: "greptimedb-bucket"
    region: "ap-southeast-1"
    root: "greptimedb-data"
    endpoint: "http://minio.minio:9000"
```

# 监控

- 安装 Prometheus Operator (例如: [kube-prometheus-stack](https://github.com/prometheus-community/helm-charts/tree/main/charts/kube-prometheus-stack))。
- 安装 ServiceMonitor CRD。

要监控 MinIO 集群，请先部署监控系统（如 Prometheus 和 Grafana）。然后在 `minio-values.yaml` 中增加以下内容，并重新执行部署命令，更新 MinIO 配置。

`labels` 必须与 Prometheus 实例的 `serviceMonitorSelector` 匹配。kube-prometheus-stack 默认选择标签 `release: <release-name>`，其中 `<release-name>` 是它的 Helm release 名称。以下示例使用的 release 名称为 `prometheus`。

```yaml
metrics:
  enabled: true
  serviceMonitor:
    enabled: true
    namespace: minio
    labels:
      release: prometheus
    interval: 30s
```

## Grafana dashboard

使用 [MinIO Dashboard](https://grafana.com/grafana/dashboards/13502-minio-dashboard/) (ID: 13502) 来监控 MinIO 的指标。

1. 登录你的 Grafana。
2. 导航至 Dashboards -> New -> Import。
3. 输入 Dashboard ID: 13502, 选择数据源并加载图表。

![MinIO Dashboard](/kubernetes-minio-monitoring-dashboard.png)

# 卸载 MinIO 集群

使用以下命令卸载 MinIO 集群：

```bash
helm -n minio uninstall minio
```

## 删除 PVCs

删除 PVCs 操作将会删除 MinIO 集群的持久化数据。请确保在继续操作之前已经备份了数据。

```bash
kubectl -n minio delete pvc -l app.kubernetes.io/instance=minio
```
