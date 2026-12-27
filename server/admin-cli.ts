import { loadConfig } from './config'
import { createDb } from './db/client'
import { migrate, pendingMigrations } from './db/migrations'
import { APP_VERSION } from './meta'
import { recordAudit } from './audit'
import { seedBuiltinMissions } from './missions'
import { createUserRecord, listUsers } from './users'
import { verifyAuditChain } from './audit'

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

function usage(): void {
  console.log(`任务推演评估系统 ${APP_VERSION} 管理命令

  node dist-server/index.js migrate                 执行数据库迁移
  node dist-server/index.js seed                    写入三条内置任务数据（幂等）
  node dist-server/index.js admin user list         列出用户
  node dist-server/index.js admin user add <name> [--display 显示名] [--roles sys_admin,data_admin]
                                                   创建用户；密码从 ADMIN_PASSWORD 或 --password 读取
  node dist-server/index.js admin audit-verify      校验审计哈希链
`)
}

export async function runAdminCli(argv: string[]): Promise<number> {
  const config = loadConfig(process.env)
  const db = await createDb(config.db)

  async function guard(): Promise<void> {
    const pending = await pendingMigrations(db)
    if (pending.length) {
      console.log(`[db] applying ${pending.length} migration(s)...`)
      const applied = await migrate(db)
      console.log(`[db] applied: ${applied.join(', ') || '(none)'}`)
    }
  }

  try {
    if (argv.length === 0) {
      usage()
      return 0
    }
    // Every administrative command expects the schema to exist; apply pending
    // migrations first so `user list` / `audit-verify` work on a fresh database.
    await guard()
    const command = argv[0]

    if (command === 'migrate') {
      const applied = await migrate(db)
      console.log(applied.length ? `已应用迁移：${applied.join(', ')}` : '数据库已是最新。')
      return 0
    }

    if (command === 'seed') {
      await guard()
      const { inserted } = await seedBuiltinMissions(db)
      console.log(inserted ? `已写入 ${inserted} 条内置任务数据修订。` : '内置任务数据已存在（或已有发布中的修订），未改动。')
      return 0
    }

    if (command === 'admin' && argv[1] === 'audit-verify') {
      const result = await verifyAuditChain(db)
      console.log(result.ok ? `审计链完整，共 ${result.checked} 条。` : `审计链断裂于 id=${result.brokenAt}`)
      return result.ok ? 0 : 1
    }

    if (command === 'admin' && argv[1] === 'user' && argv[2] === 'list') {
      const users = await listUsers(db)
      for (const user of users) {
        console.log(`${user.username.padEnd(20)} ${user.status.padEnd(9)} ${user.roles.join(',').padEnd(28)} ${user.displayName}`)
      }
      return 0
    }

    if (command === 'admin' && argv[1] === 'user' && argv[2] === 'add') {
      await guard()
      const username = argv[3]
      if (!username) throw new Error('缺少用户名：admin user add <username>')
      const displayName = option(argv, '--display') ?? username
      const roles = (option(argv, '--roles') ?? 'sys_admin').split(',').map((role) => role.trim()).filter(Boolean)
      const password = option(argv, '--password') ?? process.env.ADMIN_PASSWORD
      if (!password) throw new Error('请通过环境变量 ADMIN_PASSWORD 或 --password 提供初始密码（至少 10 位，含字母和数字）')
      const user = await db.transaction(async (tx) => {
        const created = await createUserRecord(tx, { username, displayName, password, roles })
        await recordAudit(tx, {
          actorName: 'cli',
          action: 'user.create',
          targetType: 'user',
          targetId: created.id,
          details: { username: created.username, roles: created.roles, via: 'cli' },
        })
        return created
      })
      console.log(`已创建用户 ${user.username}（${user.roles.join(', ')}）。`)
      return 0
    }

    usage()
    return argv.length ? 1 : 0
  } catch (error) {
    console.error(`[admin] ${(error as Error).message}`)
    return 1
  } finally {
    await db.close()
  }
}

const invokedDirectly = process.argv[1]?.replace(/\\/g, '/').endsWith('server/admin-cli.ts')
if (invokedDirectly) {
  runAdminCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code
  })
}
