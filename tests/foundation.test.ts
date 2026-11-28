import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { buildDisplayFilename, DEFAULT_NAMING_RULES } from "../lib/naming"
import { coreFieldMatches, parseFieldValue, assertFieldDefinition } from "../lib/fields/validation"
import { safeNextPath } from "../lib/security/redirect"
import { assertSingleWorkspace, canCreateWorkspace } from "../lib/workspace/limit"
import { assertMemberCapacity, communityEntitlements } from "../lib/entitlements"

const event = {
  company: "Örnek A.Ş.",
  event_name: "Takım Günü",
  start_date: "2026-09-17",
  instructor: "Ayşe Demir",
}

test("display filenames follow the default template", () => {
  assert.equal(
    buildDisplayFilename({ event, sequence: 7, extension: "jpg" }),
    "Örnek-A.Ş.__2026-09-17__Takım-Günü__0007.jpg",
  )
})

test("optional date and instructor tokens are omitted", () => {
  const name = buildDisplayFilename({
    event: { ...event, start_date: null },
    sequence: 1,
    extension: "jpg",
    rules: { ...DEFAULT_NAMING_RULES, includeInstructor: true },
  })
  assert.equal(name, "Örnek-A.Ş.__Takım-Günü__Ayşe-Demir__0001.jpg")
})

test("custom filename tokens can be inserted", () => {
  const name = buildDisplayFilename({
    event,
    sequence: 2,
    extension: "jpg",
    rules: { ...DEFAULT_NAMING_RULES, template: "{company}__{location}__{sequence}" },
    tokens: { location: "Ankara" },
  })
  assert.equal(name, "Örnek-A.Ş.__Ankara__0002.jpg")
})

test("field values are typed and validated", () => {
  assert.equal(parseFieldValue("date", "2026-09-17").value_date, "2026-09-17")
  assert.equal(parseFieldValue("number", "12").value_number, 12)
  assert.equal(parseFieldValue("boolean", "true").value_boolean, true)
  assert.throws(() => parseFieldValue("date", "17/09/2026"))
  assert.deepEqual(
    assertFieldDefinition({
      key: "Room Name",
      label: "Room",
      fieldType: "single_select",
      options: [{ value: "a", label: "A" }],
    }).key,
    "room_name",
  )
})

test("company and instructor backfill values match the legacy columns", () => {
  assert.equal(coreFieldMatches("Örnek A.Ş.", "Örnek A.Ş."), true)
  assert.equal(coreFieldMatches("Örnek A.Ş.", "Other"), false)
  assert.equal(coreFieldMatches("", null), true)
})

test("redirects reject protocol-relative and external URLs", () => {
  assert.equal(safeNextPath("/events/1"), "/events/1")
  assert.equal(safeNextPath("//evil.example"), "/")
  assert.equal(safeNextPath("/\\evil.example"), "/")
  assert.equal(safeNextPath("https://evil.example"), "/")
})

test("the self-hosted edition rejects a second workspace", async () => {
  assert.equal(canCreateWorkspace(0), true)
  assert.equal(canCreateWorkspace(1), false)
  assert.throws(() => assertSingleWorkspace(1), /exactly one workspace/)
  const limits = await communityEntitlements.getLimits("workspace")
  assert.equal(limits.maxWorkspaces, 1)
  await assertMemberCapacity(communityEntitlements, "workspace", 10)
  await assert.rejects(() =>
    assertMemberCapacity(
      {
        async getLimits() {
          return { maxWorkspaces: 2, maxMembers: null, maxStorageBytes: null }
        },
      },
      "workspace",
      0,
    ),
  )
})

test("the independent database enforces one Community archive", () => {
  const sql = readFileSync("db/migrations/002_scope_hardening.sql", "utf8")
  assert.match(sql, /single_community_archive/)
  assert.match(sql, /Community has one archive/)
})
