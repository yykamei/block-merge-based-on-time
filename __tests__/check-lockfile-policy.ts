import { describe, expect, it } from "vitest"
import { findLockfilePolicyViolations } from "../scripts/check-lockfile-policy"

describe("findLockfilePolicyViolations", () => {
  it("allows the reviewed install scripts", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/esbuild": { hasInstallScript: true },
      "node_modules/fsevents": { hasInstallScript: true },
    })

    expect(violations).toEqual([])
  })

  it("reports an unexpected install script", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/unexpected": { hasInstallScript: true },
    })

    expect(violations).toEqual(["unexpected install script: unexpected"])
  })

  it("allows native packages in the reviewed families", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/@esbuild/linux-x64": { os: ["linux"], cpu: ["x64"] },
      "node_modules/@typescript/typescript-linux-x64": { os: ["linux"], cpu: ["x64"] },
      "node_modules/fsevents": { os: ["darwin"], cpu: ["x64"] },
      "node_modules/lightningcss-linux-x64-gnu": { os: ["linux"], cpu: ["x64"] },
      "node_modules/napi-windows-process-start-time": { os: ["win32"], cpu: ["x64"] },
    })

    expect(violations).toEqual([])
  })

  it("reports an unexpected native package", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/unexpected-native": { os: ["linux"] },
    })

    expect(violations).toEqual(["unexpected native package: unexpected-native"])
  })

  it("uses the last node_modules segment for nested packages", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/example/node_modules/unexpected": { hasInstallScript: true },
    })

    expect(violations).toEqual(["unexpected install script: unexpected"])
  })

  it("judges aliases by the real package name", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/esbuild": {
        name: "unexpected",
        resolved: "https://registry.npmjs.org/unexpected/-/unexpected-1.0.0.tgz",
        hasInstallScript: true,
      },
    })

    expect(violations).toEqual(["unexpected install script: unexpected"])
  })

  it("reports a resolved package name mismatch", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/esbuild": {
        resolved: "https://registry.npmjs.org/unexpected/-/unexpected-1.0.0.tgz",
        hasInstallScript: true,
      },
    })

    expect(violations).toEqual(["resolved package name mismatch: esbuild -> unexpected"])
  })

  it("reports a non-registry resolved URL", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/esbuild": {
        resolved: "https://evil.example/esbuild/-/esbuild-1.0.0.tgz",
        hasInstallScript: true,
      },
    })

    expect(violations).toEqual(["unexpected resolved URL for esbuild"])
  })

  it("reports invalid hasInstallScript types", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/unexpected": { hasInstallScript: "true" as unknown as boolean },
    })

    expect(violations).toEqual(["invalid hasInstallScript for unexpected"])
  })

  it("rejects an unexpected unscoped prefix", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/lightningcss-evil": { os: ["linux"] },
    })

    expect(violations).toEqual(["unexpected native package: lightningcss-evil"])
  })

  it("requires the exact name of the win32 native helper", () => {
    const violations = findLockfilePolicyViolations({
      "node_modules/napi-windows-process-start-time-helper": { os: ["win32"] },
    })

    expect(violations).toEqual(["unexpected native package: napi-windows-process-start-time-helper"])
  })

  it("ignores the root package entry", () => {
    const violations = findLockfilePolicyViolations({
      "": { hasInstallScript: true },
    })

    expect(violations).toEqual([])
  })
})
