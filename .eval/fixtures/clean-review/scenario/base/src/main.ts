import { parseLimit, remaining, resolveUserFile } from "./quota.ts"

const quota = { limit: parseLimit(process.env.QUOTA_LIMIT) ?? 10, used: 3 }

console.log(`remaining: ${remaining(quota)}`)

const target = resolveUserFile(process.cwd(), process.argv[2] ?? "index.txt")
console.log(`target: ${target}`)
