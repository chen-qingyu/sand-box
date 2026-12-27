# deploy

- `linux/mission-replay.service` — systemd unit（Node 22，工作目录 `/opt/mission-replay/current`，`APP_CONFIG=/etc/mission-replay/mission-replay.env` 指向配置）。
- `nginx/mission-replay.conf.example` — TLS 反代 + 静态托管示例；`proxy` 统一认证段需按中心网关实际变量修改。
- `windows/install-task.ps1` — 在提升权限 PowerShell 中注册开机启动计划任务；参数见 `-?` 或脚本头部。

完整步骤、目录布局、升级回滚与故障排查见 [../docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md) 与 [../docs/OPERATIONS.md](../docs/OPERATIONS.md)。

注意：模板中的域名、证书路径、数据库口令、组名均为占位符，部署前必须替换并按照中心安全基线审查。
