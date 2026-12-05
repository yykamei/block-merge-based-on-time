// Reports unreviewed install scripts and native packages in the lockfile.
// This is a review signal, not a security boundary: the same PR can edit this
// file, so branch protection remains the enforcement point.
import { readFileSync } from "node:fs"
import path from "node:path"

export interface LockPackage {
  readonly name?: string
  readonly resolved?: string
  readonly hasInstallScript?: boolean
  readonly os?: readonly string[]
  readonly cpu?: readonly string[]
}

// Keep these lists narrow: any new install script or native package must be
// reviewed before it can run in CI or ship in the bundle.
const ALLOWED_INSTALL_SCRIPTS = new Set(["esbuild", "fsevents"])
const ALLOWED_NATIVE_PACKAGES = [
  /^@biomejs\/cli-/,
  /^@esbuild\//,
  /^@rolldown\/binding-/,
  /^@typescript\/typescript-/,
  /^fsevents$/,
  /^lightningcss-(android|darwin|freebsd|linux|win32)-/,
  /^napi-windows-process-start-time$/,
]

/**
 * Returns the lockfile entries that violate the allowlists.
 *
 * Use it from tests and tooling. Running this file checks the repository
 * lockfile and exits non-zero when a violation is found.
 *
 * ```ts
 * const violations = findLockfilePolicyViolations(lockfile.packages)
 * ```
 */
export function findLockfilePolicyViolations(packages: Record<string, LockPackage>): string[] {
  const violations: string[] = []

  for (const [key, pkg] of Object.entries(packages)) {
    const pathName = packageName(key)
    if (pathName === undefined) continue
    // npm aliases store the alias in the path and the real package in `name`.
    const name = pkg.name ?? pathName

    if (pkg.resolved !== undefined) {
      const resolvedName = registryPackageName(pkg.resolved)
      if (resolvedName === undefined) {
        violations.push(`unexpected resolved URL for ${name}`)
      } else if (resolvedName !== name) {
        violations.push(`resolved package name mismatch: ${name} -> ${resolvedName}`)
      }
    }

    if (pkg.hasInstallScript !== undefined && typeof pkg.hasInstallScript !== "boolean") {
      violations.push(`invalid hasInstallScript for ${name}`)
    } else if (pkg.hasInstallScript === true && !ALLOWED_INSTALL_SCRIPTS.has(name)) {
      violations.push(`unexpected install script: ${name}`)
    }

    const hasNativeFields = Array.isArray(pkg.os) || Array.isArray(pkg.cpu)
    if ((pkg.os !== undefined && !Array.isArray(pkg.os)) || (pkg.cpu !== undefined && !Array.isArray(pkg.cpu))) {
      violations.push(`invalid os or cpu for ${name}`)
    } else if (hasNativeFields && !ALLOWED_NATIVE_PACKAGES.some((pattern) => pattern.test(name))) {
      violations.push(`unexpected native package: ${name}`)
    }
  }

  return violations
}

function packageName(key: string): string | undefined {
  if (key === "") return undefined
  const index = key.lastIndexOf("node_modules/")
  return index === -1 ? key : key.slice(index + "node_modules/".length)
}

// The policy only accepts tarballs from the public npm registry. Other
// sources must be reviewed and added deliberately.
function registryPackageName(resolved: string): string | undefined {
  const prefix = "https://registry.npmjs.org/"
  if (!resolved.startsWith(prefix)) return undefined

  const path = resolved.slice(prefix.length)
  const marker = path.indexOf("/-/")
  if (marker === -1) return undefined

  return decodeURIComponent(path.slice(0, marker))
}

function main(): void {
  const lockfilePath = path.join(import.meta.dirname, "..", "package-lock.json")
  const lockfile = JSON.parse(readFileSync(lockfilePath, "utf8")) as {
    packages?: Record<string, LockPackage>
  }
  if (lockfile.packages === undefined) {
    throw new Error(`${lockfilePath} has no "packages" entry.`)
  }

  const violations = findLockfilePolicyViolations(lockfile.packages)
  if (violations.length > 0) {
    console.error("Lockfile policy violations:")
    for (const violation of violations) {
      console.error(`- ${violation}`)
    }
    process.exitCode = 1
    return
  }

  console.log("Lockfile policy check passed.")
}

const isMain = (import.meta as { main?: boolean }).main
if (isMain === undefined) {
  throw new Error("This script requires Node.js 22.18 or later.")
}
if (isMain) {
  main()
}
