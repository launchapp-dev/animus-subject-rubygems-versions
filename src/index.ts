import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-rubygems-versions";
const VERSION = "0.1.0";
const SUBJECT_KIND = "rubygems.version";

interface Config {
  apiUrl: string;
  gemName: string;
  version?: string;
  platform?: string;
  prerelease?: boolean;
  query?: string;
}

interface RubyGemsDependency {
  name: string;
  requirements: string;
}

interface RubyGemsVersion {
  authors?: string;
  built_at?: string | null;
  created_at?: string | null;
  description?: string | null;
  downloads_count?: number;
  number: string;
  summary?: string | null;
  platform?: string | null;
  ruby_version?: string | null;
  rubygems_version?: string | null;
  prerelease?: boolean;
  licenses?: string[] | string | null;
  requirements?: string[] | string | null;
  sha?: string | null;
  metadata?: Record<string, string>;
  project_uri?: string;
  gem_uri?: string;
  homepage_uri?: string | null;
  wiki_uri?: string | null;
  documentation_uri?: string | null;
  mailing_list_uri?: string | null;
  source_code_uri?: string | null;
  bug_tracker_uri?: string | null;
  dependencies?: {
    development?: RubyGemsDependency[];
    runtime?: RubyGemsDependency[];
  };
}

interface RubyGemsLatest {
  version: string;
}

interface GemVersion {
  gem: string;
  version: RubyGemsVersion;
  latest: boolean;
}

interface ListResult {
  versions: GemVersion[];
  next_cursor: string | null;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function boolValue(value: string | undefined, name: string): boolean | undefined {
  if (value === undefined) return undefined;
  if (/^(1|true|yes)$/i.test(value)) return true;
  if (/^(0|false|no)$/i.test(value)) return false;
  throw new Error(`${name} must be true or false`);
}

function readConfig(): Config {
  const gemName = optionalEnv("RUBYGEMS_GEM");
  if (!gemName) throw new Error("RUBYGEMS_GEM is required");
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("RUBYGEMS_API_URL"), "https://rubygems.org"),
    gemName,
    version: optionalEnv("RUBYGEMS_VERSION"),
    platform: optionalEnv("RUBYGEMS_PLATFORM"),
    prerelease: boolValue(optionalEnv("RUBYGEMS_PRERELEASE"), "RUBYGEMS_PRERELEASE"),
    query: optionalEnv("RUBYGEMS_QUERY"),
  };
}

function versionPlatform(version: RubyGemsVersion): string {
  return version.platform?.trim() || "ruby";
}

function versionSubjectId(gemName: string, version: string, platform: string): string {
  return `${SUBJECT_KIND}:${gemName}:${version}:${platform}`;
}

function parseVersionId(id: string, fallbackGemName: string, fallbackPlatform = "ruby"): { gemName: string; version: string; platform: string } {
  if (!id.startsWith(`${SUBJECT_KIND}:`)) {
    if (id.trim()) return { gemName: fallbackGemName, version: id.trim(), platform: fallbackPlatform };
    throw new Error(`expected id '${SUBJECT_KIND}:<gem>:<version>:<platform>', got '${id}'`);
  }
  const rest = id.slice(`${SUBJECT_KIND}:`.length);
  const platformSplit = rest.lastIndexOf(":");
  if (platformSplit < 1 || platformSplit === rest.length - 1) throw new Error(`expected id '${SUBJECT_KIND}:<gem>:<version>:<platform>', got '${id}'`);
  const left = rest.slice(0, platformSplit);
  const versionSplit = left.lastIndexOf(":");
  if (versionSplit < 1 || versionSplit === left.length - 1) throw new Error(`expected id '${SUBJECT_KIND}:<gem>:<version>:<platform>', got '${id}'`);
  return { gemName: left.slice(0, versionSplit), version: left.slice(versionSplit + 1), platform: rest.slice(platformSplit + 1) };
}

function toIso(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}

function asArray(value: string[] | string | null | undefined): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function nativeStatus(version: GemVersion): string {
  if (version.version.prerelease) return "prerelease";
  if (version.latest) return "latest";
  return "released";
}

function statusFromVersion(version: GemVersion): SubjectStatus {
  return nativeStatus(version) === "prerelease" ? "in-progress" : "done";
}

function priorityFromVersion(version: GemVersion): number | undefined {
  const status = nativeStatus(version);
  if (status === "prerelease") return 2;
  if (status === "latest") return 5;
  if (status === "released") return 4;
  return undefined;
}

function labelsFromVersion(config: Config, version: GemVersion): string[] {
  const item = version.version;
  const labels = new Set<string>([config.gemName, item.number, versionPlatform(item), nativeStatus(version)]);
  for (const value of [
    item.authors,
    item.ruby_version,
    item.rubygems_version,
    item.sha,
    ...(asArray(item.licenses)),
    ...(item.dependencies?.runtime ?? []).map((dep) => dep.name),
    ...(item.dependencies?.development ?? []).map((dep) => dep.name),
  ]) {
    if (value) labels.add(String(value));
  }
  return [...labels];
}

function subjectFromVersion(config: Config, version: GemVersion): Subject {
  const item = version.version;
  const created = toIso(item.created_at) ?? toIso(item.built_at) ?? new Date().toISOString();
  const updated = toIso(item.created_at) ?? created;
  const platform = versionPlatform(item);
  return {
    id: versionSubjectId(config.gemName, item.number, platform),
    kind: SUBJECT_KIND,
    title: `RubyGems version ${config.gemName} ${item.number} (${platform})`,
    description: item.description || item.summary || undefined,
    status: statusFromVersion(version),
    created_at: created,
    updated_at: updated,
    labels: labelsFromVersion(config, version),
    assignee: item.authors,
    url: item.project_uri || `https://rubygems.org/gems/${encodeURIComponent(config.gemName)}/versions/${encodeURIComponent(item.number)}`,
    native_status: nativeStatus(version),
    priority: priorityFromVersion(version),
    custom: {
      gem: config.gemName,
      version: item.number,
      platform,
      latest: version.latest,
      prerelease: Boolean(item.prerelease),
      authors: item.authors,
      built_at: item.built_at,
      created_at: item.created_at,
      downloads_count: item.downloads_count,
      summary: item.summary,
      ruby_version: item.ruby_version,
      rubygems_version: item.rubygems_version,
      licenses: item.licenses,
      requirements: item.requirements,
      sha: item.sha,
      metadata: item.metadata,
      project_uri: item.project_uri,
      gem_uri: item.gem_uri,
      homepage_uri: item.homepage_uri,
      documentation_uri: item.documentation_uri,
      source_code_uri: item.source_code_uri,
      bug_tracker_uri: item.bug_tracker_uri,
      dependencies: item.dependencies,
    },
  };
}

function matchesFilters(config: Config, version: GemVersion, params: SubjectListParams): boolean {
  const subject = subjectFromVersion(config, version);
  if (config.version && version.version.number !== config.version) return false;
  if (config.platform && versionPlatform(version.version) !== config.platform) return false;
  if (config.prerelease !== undefined && Boolean(version.version.prerelease) !== config.prerelease) return false;
  if (config.query) {
    const needle = config.query.toLowerCase();
    const haystack = `${subject.title} ${subject.description ?? ""} ${(subject.labels ?? []).join(" ")}`.toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function versionsFromBody(gemName: string, versions: RubyGemsVersion[], latestVersion?: string): GemVersion[] {
  const fallbackLatest = versions.find((item) => !item.prerelease)?.number ?? versions[0]?.number;
  const latest = latestVersion ?? fallbackLatest;
  return versions.map((version) => ({ gem: gemName, version, latest: Boolean(latest && version.number === latest && !version.prerelease) }));
}

function versionFromBody(gemName: string, versions: RubyGemsVersion[], version: string, platform = "ruby", latestVersion?: string): GemVersion | null {
  return versionsFromBody(gemName, versions, latestVersion).find((item) => item.version.number === version && versionPlatform(item.version) === platform) ?? null;
}

class RubyGemsVersionsClient {
  constructor(private readonly config: Config) {}

  async request<T>(path: string): Promise<T> {
    const headers = new Headers();
    headers.set("Accept", "application/json");
    headers.set("User-Agent", `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME})`);
    const response = await fetch(`${this.config.apiUrl}${path}`, { headers });
    const text = await response.text();
    if (!response.ok) throw new Error(`RubyGems API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return text ? JSON.parse(text) as T : undefined as T;
  }

  async listVersions(gemName: string): Promise<RubyGemsVersion[]> {
    return this.request<RubyGemsVersion[]>(`/api/v1/versions/${encodeURIComponent(gemName)}.json`);
  }

  async latest(gemName: string): Promise<RubyGemsLatest | null> {
    try {
      return await this.request<RubyGemsLatest>(`/api/v1/versions/${encodeURIComponent(gemName)}/latest.json`);
    } catch {
      return null;
    }
  }

  async getVersion(gemName: string, version: string, platform: string): Promise<RubyGemsVersion> {
    const query = platform ? `?platform=${encodeURIComponent(platform)}` : "";
    return this.request<RubyGemsVersion>(`/api/v2/rubygems/${encodeURIComponent(gemName)}/versions/${encodeURIComponent(version)}.json${query}`);
  }

  async list(): Promise<ListResult> {
    const [versions, latest] = await Promise.all([this.listVersions(this.config.gemName), this.latest(this.config.gemName)]);
    return { versions: versionsFromBody(this.config.gemName, versions, latest?.version), next_cursor: null };
  }

  async get(gemName: string, version: string, platform: string): Promise<GemVersion> {
    const [body, latest] = await Promise.all([this.getVersion(gemName, version, platform), this.latest(gemName)]);
    return { gem: gemName, version: body, latest: Boolean(latest?.version === body.number && !body.prerelease) };
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: RubyGemsVersionsClient; config: Config } | null = null;
  const runtime = (): { client: RubyGemsVersionsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new RubyGemsVersionsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const result = await client.list();
      return {
        subjects: result.versions.filter((version) => matchesFilters(config, version, params)).map((version) => subjectFromVersion(config, version)),
        next_cursor: result.next_cursor,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      const parsed = parseVersionId(params.id, config.gemName, config.platform ?? "ruby");
      return subjectFromVersion(config, await client.get(parsed.gemName, parsed.version, parsed.platform));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["released", "latest", "prerelease"],
        status_dispatch_hints: [
          { native_status: "released", status: "done" },
          { native_status: "latest", status: "done" },
          { native_status: "prerelease", status: "in-progress" },
        ],
        custom_fields: ["gem", "version", "platform", "latest", "prerelease", "authors", "built_at", "created_at", "downloads_count", "summary", "ruby_version", "rubygems_version", "licenses", "requirements", "sha", "metadata", "project_uri", "gem_uri", "homepage_uri", "documentation_uri", "source_code_uri", "bug_tracker_uri", "dependencies"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export { RubyGemsVersionsClient, asArray, boolValue, labelsFromVersion, matchesFilters, nativeStatus, parseVersionId, priorityFromVersion, statusFromVersion, subjectFromVersion, toIso, versionFromBody, versionPlatform, versionSubjectId, versionsFromBody };

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "RubyGems versions subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "RUBYGEMS_GEM", description: "RubyGems gem name.", required: true },
    { name: "RUBYGEMS_API_URL", description: "Optional RubyGems API base URL. Defaults to https://rubygems.org.", required: false },
    { name: "RUBYGEMS_VERSION", description: "Optional local gem version filter.", required: false },
    { name: "RUBYGEMS_PLATFORM", description: "Optional local platform filter, for example ruby or java.", required: false },
    { name: "RUBYGEMS_PRERELEASE", description: "Optional local prerelease filter, true or false.", required: false },
    { name: "RUBYGEMS_QUERY", description: "Optional local text query applied to list calls.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
