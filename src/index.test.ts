import { describe, expect, it } from "vitest";
import {
  asArray,
  boolValue,
  labelsFromVersion,
  matchesFilters,
  nativeStatus,
  parseVersionId,
  statusFromVersion,
  subjectFromVersion,
  toIso,
  versionFromBody,
  versionPlatform,
  versionSubjectId,
  versionsFromBody,
} from "./index";

const config = {
  apiUrl: "https://rubygems.org",
  gemName: "demo-gem",
};

const latest = {
  authors: "LaunchApp",
  built_at: "2026-05-28T00:00:00.000Z",
  created_at: "2026-05-28T08:00:00.000Z",
  description: "Useful gem",
  downloads_count: 42,
  number: "2.0.0",
  summary: "Useful",
  platform: "ruby",
  ruby_version: ">= 3.1",
  rubygems_version: ">= 3.4",
  prerelease: false,
  licenses: ["MIT"],
  requirements: [],
  sha: "abc123",
  project_uri: "https://rubygems.org/gems/demo-gem/versions/2.0.0",
  gem_uri: "https://rubygems.org/gems/demo-gem-2.0.0.gem",
  source_code_uri: "https://github.com/launchapp-dev/demo-gem",
  dependencies: {
    runtime: [{ name: "rack", requirements: ">= 3" }],
    development: [{ name: "rspec", requirements: "~> 3" }],
  },
};

const prerelease = {
  ...latest,
  number: "2.1.0.pre",
  created_at: "2026-05-29T08:00:00.000Z",
  prerelease: true,
  sha: "def456",
};

const native = {
  ...latest,
  number: "1.9.0",
  platform: "x86_64-linux",
  created_at: "2026-05-27T08:00:00.000Z",
  sha: "ghi789",
};

const body = [prerelease, latest, native];

describe("RubyGems version mapping", () => {
  it("maps version details to subjects", () => {
    const versions = versionsFromBody("demo-gem", body, "2.0.0");
    const version = versions.find((item) => item.version.number === "2.0.0")!;

    expect(version.latest).toBe(true);
    expect(nativeStatus(version)).toBe("latest");
    expect(statusFromVersion(version)).toBe("done");

    const subject = subjectFromVersion(config, version);
    expect(subject.id).toBe("rubygems.version:demo-gem:2.0.0:ruby");
    expect(subject.kind).toBe("rubygems.version");
    expect(subject.title).toBe("RubyGems version demo-gem 2.0.0 (ruby)");
    expect(subject.created_at).toBe("2026-05-28T08:00:00.000Z");
    expect(subject.custom?.downloads_count).toBe(42);
    expect(subject.custom?.sha).toBe("abc123");
  });

  it("maps prerelease status and platform ids", () => {
    const versions = versionsFromBody("demo-gem", body, "2.0.0");
    const pre = versions.find((item) => item.version.number === "2.1.0.pre")!;
    const linux = versions.find((item) => item.version.platform === "x86_64-linux")!;

    expect(nativeStatus(pre)).toBe("prerelease");
    expect(statusFromVersion(pre)).toBe("in-progress");
    expect(versionPlatform(linux.version)).toBe("x86_64-linux");
    expect(versionSubjectId("demo-gem", "1.9.0", "x86_64-linux")).toBe("rubygems.version:demo-gem:1.9.0:x86_64-linux");
  });

  it("filters by local and list parameters", () => {
    const versions = versionsFromBody("demo-gem", body, "2.0.0");
    expect(versions.filter((version) => matchesFilters({ ...config, prerelease: true }, version, {}))).toHaveLength(1);
    expect(versions.filter((version) => matchesFilters({ ...config, platform: "x86_64-linux" }, version, {}))).toHaveLength(1);
    expect(versions.filter((version) => matchesFilters({ ...config, query: "rack" }, version, {}))).toHaveLength(3);
    expect(versions.filter((version) => matchesFilters(config, version, { status: ["in-progress"] }))).toHaveLength(1);
    expect(versions.filter((version) => matchesFilters(config, version, { labels_all: ["MIT", "rack"] }))).toHaveLength(3);
  });

  it("finds specific versions and labels metadata", () => {
    const version = versionFromBody("demo-gem", body, "2.0.0", "ruby", "2.0.0")!;
    expect(labelsFromVersion(config, version)).toEqual(["demo-gem", "2.0.0", "ruby", "latest", "LaunchApp", ">= 3.1", ">= 3.4", "abc123", "MIT", "rack", "rspec"]);
    expect(parseVersionId("rubygems.version:demo-gem:2.0.0:ruby", "fallback")).toEqual({ gemName: "demo-gem", version: "2.0.0", platform: "ruby" });
    expect(parseVersionId("2.0.0", "demo-gem", "java")).toEqual({ gemName: "demo-gem", version: "2.0.0", platform: "java" });
  });
});

describe("helpers", () => {
  it("normalizes arrays, dates, and booleans", () => {
    expect(asArray("MIT")).toEqual(["MIT"]);
    expect(asArray(["MIT", "Apache-2.0"])).toEqual(["MIT", "Apache-2.0"]);
    expect(toIso("2026-05-28T08:00:00Z")).toBe("2026-05-28T08:00:00.000Z");
    expect(boolValue("yes", "RUBYGEMS_PRERELEASE")).toBe(true);
    expect(boolValue("false", "RUBYGEMS_PRERELEASE")).toBe(false);
    expect(() => boolValue("maybe", "RUBYGEMS_PRERELEASE")).toThrow("RUBYGEMS_PRERELEASE must be true or false");
  });
});
