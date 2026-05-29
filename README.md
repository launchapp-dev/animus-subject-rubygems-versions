# animus-subject-rubygems-versions

RubyGems version subject backend for Animus.

## Install

```bash
animus plugin install launchapp-dev/animus-subject-rubygems-versions --signature-policy strict
```

## Configuration

Required environment:

- `RUBYGEMS_GEM`

Optional environment:

- `RUBYGEMS_API_URL` defaults to `https://rubygems.org`.
- `RUBYGEMS_VERSION` filters a specific gem version locally.
- `RUBYGEMS_PLATFORM` filters native platform variants locally.
- `RUBYGEMS_PRERELEASE` filters prerelease state locally.
- `RUBYGEMS_QUERY` applies a local text query to list calls.

## Subject Kind

This plugin serves `rubygems.version` subjects. Subject ids are shaped as:

```text
rubygems.version:rails:7.1.3:ruby
```

The plugin lists and reads RubyGems versions. Platform, prerelease state,
authors, checksums, download counts, Ruby/RubyGems requirements, project links,
licenses, dependencies, and release timestamps are preserved in `custom`.
