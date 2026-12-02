---
keywords: [GreptimeDB 企业版, Okta, SSO, OIDC, RBAC, 角色映射]
description: 将 Okta 用户组映射到 GreptimeDB 企业版角色，并在 Dashboard 验证访问权限。
---

# 将 Okta 用户组映射到 GreptimeDB 角色

GreptimeDB 企业版支持按 Okta 用户组分配数据库角色，实现基于角色的访问控制（RBAC）。
使用 Okta Org Authorization Server 时，GreptimeDB 通过远程 OpenID Connect（OIDC）
内省验证 access token，从 UserInfo 读取 `groups`，再查找
对应的数据库角色。操作权限和访问控制列表（ACL）均由角色提供。GreptimeDB 根据
issuer 和 `sub` 识别单点登录（SSO）用户，并在认证时推导该用户的权限。这类身份只存在于
认证过程中，已有的密码账号照常可用。

:::note 版本兼容性
本文适用于 Nightly。请使用支持 `jwt_auth.group_role_mapping_file` 的 GreptimeDB
企业版和支持 SSO 的企业版 Dashboard。如果通过 dashboard-apiserver 部署，请使用
能够转发 Bearer 凭证的版本。
:::

## 1. 配置 Okta 应用

按照[配置 Okta](./sso.md#配置-okta)创建 OIDC **Single-Page Application**，使用
Authorization Code + PKCE，并将 **Client authentication** 设为 **None**。Issuer
填写 Okta 组织 URL，例如 `https://your-org.okta.com`；`/oauth2/default` 前缀属于
自定义 Authorization Server，不在本文范围内。登记与实际访问地址精确匹配的
Dashboard 登录回调 URI，例如 `https://dashboard.example.com/dashboard/auth/callback`，
并记录应用的 client ID。

Okta Org Authorization Server 签发的 access token 用于访问 Okta 自身的资源，其受众
（audience）无法自定义。在远程 OIDC 模式下，GreptimeDB 通过内省把 token 绑定到
`jwt_auth.issuer` 和 `jwt_auth.client_id`，不校验 audience；Okta 为该 client 签发、带
`openid` scope 的每个有效 Bearer access token 都能通过这项检查。需要为专属 API 受众签发
token 的部署，应使用 Okta 的
[自定义 Authorization Server](https://developer.okta.com/docs/concepts/auth-servers/#org-authorization-server)，
这超出本文的范围。

本例使用 `greptimedb-alpha-readers` 和 `greptimedb-beta-readers` 两个 Okta
用户组，每组各加入一名测试用户。在应用的 **Assignments** 中分配这两个组，并分别
核对应用分配和组成员关系。若使用已有组，请在后续步骤中替换组名。

## 2. 让 Okta UserInfo 返回用户组

在应用的 **Sign On** 设置中，编辑 **OpenID Connect ID Token** 下的
**Group Claims**。如果找不到这些字段，先展开 **Show legacy configuration**。
将声明名设为 `groups`。

按授权组本身的来源选择声明类型。先在 **Directory → People** 确认每位用户加入了哪些
授权组，再到 **Directory → Groups** 查看这些组的来源。由外部目录同步的用户如果加入的是
Okta 原生组，与 Okta 原生用户使用相同的名称过滤方案。

- **仅使用 Okta 原生组：** 选择 **Filter → Matches regex**，只匹配用于此次部署的组：

  ```text
  ^greptimedb-(alpha|beta)-readers$
  ```

- **使用外部导入组，或同时使用两类组：** 选择 **Expression**，将占位符替换为
  允许参与映射的 Okta 用户组 ID：

  ```text
  getFilteredGroups({"<OKTA_GROUP_ID_1>", "<OKTA_GROUP_ID_2>"}, "group.name", 40)
  ```

  表达式返回允许列表中用户已加入的组的名称，`40` 是每位用户的返回数量上限。
  GreptimeDB 按返回的组名匹配映射，因此允许列表中的组名须互不重复。参见
  [Okta 静态允许列表指南](https://developer.okta.com/docs/guides/customize-tokens-static/main/)。

- **来自同一目录且组名有专用前缀：** 如果可以按名称选组，使用表达式
  `Groups.startsWith("<DIRECTORY_INSTANCE_ID>", "greptimedb-", 40)`，填入目录集成
  的实例 ID。用户新加入符合前缀的组时，这些组也可出现在声明中。如需固定授权组范围，
  使用上面的 ID 允许列表。参见
  [Okta 动态允许列表指南](https://developer.okta.com/docs/guides/customize-tokens-dynamic/main/)。

保存应用设置。Org Authorization Server 的配置细节见
[Okta 用户组声明指南](https://developer.okta.com/docs/guides/customize-tokens-groups-claim/main/#add-a-groups-claim-for-the-org-authorization-server)。
在步骤 5 部署 `scopes` 配置后，用新会话登录，以 access token 作为 Bearer 凭证请求
发现的 UserInfo 端点（通常为 `GET /oauth2/v1/userinfo`），确认响应中有预期的 `groups`
字符串数组。GreptimeDB 只使用这份 UserInfo 响应中的 `groups` 值做映射。

## 3. 创建 GreptimeDB 角色

以已有的 GreptimeDB 管理员身份，在映射用户将要访问的 catalog 中创建角色。
本例使用 `greptime` catalog，`public` 数据库中需事先准备以下两张表：

| Okta 用户组 | 角色名 | 访问权限 |
| --- | --- | --- |
| `greptimedb-alpha-readers` | `alpha_reader` | 对 `public.alpha_metrics` 执行 `SELECT` |
| `greptimedb-beta-readers` | `beta_reader` | 对 `public.beta_metrics` 执行 `SELECT` |

向 `POST /v1/roles` 提交允许的操作和表级 ACL。替换示例中的服务地址和管理员
用户名；`curl` 会提示输入管理员密码。

```shell
curl --include --user '<admin-user>' \
  'https://greptimedb.example.com/v1/roles?db=greptime-public' \
  --header 'Content-Type: application/json' \
  --data '{
    "name": "alpha_reader",
    "allowed_ops": ["sql.select"],
    "acl_map": {
      "public": [{"type": "match", "table": "alpha_metrics"}]
    }
  }'
```

将角色名和表名分别替换为 `beta_reader` 和 `beta_metrics`，再次执行请求。
创建成功后返回 `201 Created` 和角色定义。核对返回的 `catalog`、`allowed_ops`
和 `acl_map`，并记录角色的 `id`。映射文件使用角色**名称**，当前用户接口返回角色 **ID**。

支持角色管理的 Enterprise Dashboard 会在**角色管理**页面列出已创建的角色和内置的
`__ops_*` 系统角色。Dashboard 的角色编辑器只修改角色允许的操作，并保留已有的表级
ACL，因此请按上例通过角色 API 创建 ACL。

![企业版 Dashboard 的角色管理页面，列出两个只有 SELECT 权限的自定义角色和内置系统角色](/ent_user/role-management.png)

## 4. 编写用户组与角色的映射

将以下内容保存为 `group-roles.json`：

```json
{
  "catalog": "greptime",
  "mapping_field": "groups",
  "roles": {
    "greptimedb-alpha-readers": "alpha_reader",
    "greptimedb-beta-readers": "beta_reader"
  }
}
```

- `catalog` 指定查找角色的 catalog，默认是 `greptime`。非管理员用户须连接到
  此 catalog 下由映射角色授权访问的数据库。
- `mapping_field` 是 UserInfo 顶层字段名，须与响应中的字段名逐字一致。字段值可以是
  字符串或字符串数组。
- `roles` 是非空对象。键必须与 Okta 返回的组名完全一致，区分大小写；值是指定
  catalog 中的角色名。若命中多个组，GreptimeDB 会对角色去重（最多 64 个），
  分别合并操作权限和 ACL。一个角色授予的操作也可能适用于另一个角色授权的表。
  为用户分配多个角色时，请核对合并后的权限范围。
- 可选的 `"*"` 条目只在没有命中任何显式映射时提供兜底角色，包括组声明缺失、
  为 `null` 或为空数组的情况。组声明类型不合法则直接拒绝。本例省略兜底规则，
  没有匹配组的用户无法通过认证。

普通访问请使用权限范围明确的自定义角色。映射目标 `admin` 指向拥有全部权限的
内置管理员角色；`role:admin` 指向字面名称为 `admin` 的自定义角色。

映射必须是进程可读的普通文件，大小不超过 64 KiB。使用严格 JSON，解析器会拒绝未知
字段和重复的组名键。映射文件控制 Okta 用户能获得哪些角色，请限制文件的写入权限。

## 5. 配置 GreptimeDB 和 Dashboard

将以下配置合并到 standalone 或 Frontend 的 TOML 中。`user_provider` 放在顶层，
位于所有 TOML 表段之前。若部署已配置企业版用户 Provider，保留现有设置即可。
在同一个 `jwt_auth` 插件条目中加入以下选项，并替换 issuer 和 client ID：

```toml
user_provider = "greptime_ee_user_provider:"

[[plugins]]
[plugins.jwt_auth]
issuer = "https://your-org.okta.com"
client_id = "your-oidc-app-client-id"
introspection_client_id_location = "query"
scopes = ["openid", "profile", "email", "groups"]
display_name = "Okta"
group_role_mapping_file = "/etc/greptimedb/sso/group-roles.json"
```

`introspection_client_id_location = "query"` 将 `client_id` 放到请求 URL 的查询参数中，
用于 Okta 公共客户端内省。远程 OIDC 配置应省略 `secret`、`public_key`、`jwks_url`、
`audience`、`algorithm` 和其他 JWKS 选项。保持 `auto_provision` 及其权限和数据库列表
为未设置状态：组映射与自动开户互斥，两者同时出现时 Frontend 启动失败。

Dashboard 会在 OIDC 授权请求中使用 `scopes`。加入 `openid` 和 `groups`，并保留
`profile` 以获取 UserInfo 中默认用于显示用户名的 `preferred_username`。Okta 需要
授予 `groups` scope，再根据应用的 Group Claims 设置返回组声明。

通过 HTTPS 提供 Dashboard 服务。浏览器需要访问 Okta 授权和令牌端点，GreptimeDB
需要通过可信 HTTPS 访问 discovery、内省和 UserInfo 端点。如果通过 dashboard-apiserver
部署，将实例指向已配置的 Frontend，并在 dashboard-apiserver 配置中设置
`enableUserAuthentication: true`。

### 在 Kubernetes 挂载映射文件

在与集群相同的命名空间创建 ConfigMap。将 `NAMESPACE` 设为集群的命名空间，然后在
`group-roles.json` 所在目录运行：

```shell
kubectl -n "$NAMESPACE" create configmap okta-role-mapping \
  --from-file=group-roles.json=./group-roles.json
```

使用 [Helm 部署企业版](./deploy-on-kubernetes/installation.md)时，将上文 TOML 合并
到 `frontend.configData`。如果部署设置了 `frontend.configFile`，将 TOML 写入该文件，
chart 会只采用 `configFile` 的内容。如果已开启 `auth.enabled`，请确认已设置 `auth.useBuiltIn: true` 来选择企业版
用户 Provider。将以下挂载配置加入现有 Helm values，保留已有的卷和挂载项：

```yaml
frontend:
  podTemplate:
    volumes:
      - name: sso-group-roles
        configMap:
          name: okta-role-mapping
    main:
      volumeMounts:
        - name: sso-group-roles
          mountPath: /etc/greptimedb/sso
          readOnly: true
```

如果直接管理 `GreptimeDBCluster`，在 `spec.frontend.config` 中填写 TOML，并在
`spec.frontend.template` 中声明卷和挂载项。使用
[具名 Frontend 分组](/user-guide/deployments-administration/deploy-on-kubernetes/configure-frontend-groups.md)时，
在每个接收流量的分组中设置 `config` 和 `template`。

按上例挂载整个目录，目录中的文件会随 ConfigMap 更新；通过 `subPath` 挂载的单个文件
保留容器启动时的内容，直到 Pod 重启。非 Kubernetes 部署中，将 JSON 放到配置指定的
路径，并赋予 GreptimeDB 进程读权限。

### 上线与更新映射

应用 Helm 或 `GreptimeDBCluster` 配置变更，等待所有接收流量的 Frontend 就绪。
非 Kubernetes 部署需重启已配置的进程。启用或停用组映射时，只在认证配置相同的副本之间
切换流量。缺少组映射配置的副本会按 UserInfo 中的用户名查找已有账号，并套用该账号的
权限。

GreptimeDB 在启动时检查映射文件，文件不可读或内容无效时启动失败；每次 SSO 认证时还会
重新读取该文件。修改规则时，更新 ConfigMap 或原子替换同一路径下的文件。服务端收到
变更后，新的 Bearer HTTP 请求和新建的 SQL 连接会使用新规则。ConfigMap 投影有延迟，
请逐一检查各副本上的文件。如果 ConfigMap 不可变，需新建 ConfigMap，更新卷引用后滚动
部署。已有 SQL 连接保留会话权限；需要立即撤权时，应关闭相关连接。修改 TOML 或映射
路径仍需重启。

## 6. 验证与排查

1. 直接请求 `GET /v1/auth/config`，或通过 [Dashboard 代理](./sso.md#工作原理)请求。
   确认 `auth_required: true`，且 `oidc` 登录方式返回预期的 issuer、client ID
   和 `groups` scope。
2. 为两个测试用户分别开启新浏览器会话，用 Okta 登录。检查
   `GET /v1/users/current?db=greptime-public`，确认 `auth_source: "sso"`，且
   `role_ids` 与步骤 3 记录的对应角色 ID 一致。
3. 在 `public` 数据库中分别执行 `SELECT * FROM public.alpha_metrics LIMIT 1`
   和 `SELECT * FROM public.beta_metrics LIMIT 1`。仅属于一个组的用户应能查询
   该组对应的表，查询另一张表应被拒绝（HTTP `403`）。
4. 用已分配应用但没有匹配组的用户测试。未配置 `"*"` 规则时，该用户的 Bearer
   请求应被拒绝（HTTP `401`）。
5. 如需验证映射更新，在测试环境中变更一条规则。等待 Frontend 读取到新文件后，使用
   同一个尚未过期的 token 重试 HTTP 请求，核对角色 ID 和查询结果，再恢复原映射。

Frontend 启动日志中的 `Bearer authentication configured` 应显示
`verification="oidc_introspection"` 和 `identity_resolution="group_role_mapping"`。
排查时，可在处理请求的服务端将 `[logging]` 中的 `level` 临时设为
`"info,user_server=debug"`。如果使用 Helm 管理日志配置，在 `frontend.logging.filters`
中加入 `user_server=debug`。根据日志阶段缩小范围：

| 现象或日志阶段 | 检查项 |
| --- | --- |
| 界面只有密码入口 | 检查 dashboard-apiserver 的 `enableUserAuthentication`、实例的 Frontend 地址和原始 `/v1/auth/config` 响应。 |
| `introspection` 或 `userinfo` | 核对 issuer、client ID、`query` 参数位置、HTTPS 连通性和 access token 的有效性。UserInfo 须包含 `sub` 和用于显示用户名的字段。 |
| `group_mapping_file` | 检查处理请求的 Frontend 中的文件路径和挂载、文件权限、大小及 JSON 语法。 |
| `group_selection` | 检查应用分配、用户实际加入的组、成功授予的 scope、UserInfo 声明类型和组名。修改组声明配置后重新登录。 |
| `role_lookup` | 确认指定 catalog 中存在这些角色名。 |
| `/v1/users/current` 成功但查询被拒绝 | 核对角色的操作权限以及对应数据库和表的 ACL。 |
| 不同副本返回的权限不一致 | 检查各 Frontend 的配置是否一致，以及映射文件是否已更新。 |

排查完成后恢复原日志级别。分享日志或提交支持请求前，先删除其中的 access token、
ID token、密码和 OAuth 回调 URL。
