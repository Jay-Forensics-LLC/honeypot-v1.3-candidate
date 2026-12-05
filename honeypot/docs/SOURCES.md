# Upstream references reviewed during build

These links support configuration choices; they do not replace native validation
against the deployed versions. Reviewed 2026-09-27. Project code is original glue,
not copied upstream source. Images/packages retain their own upstream licenses.

- [Cowrie Docker configuration](https://docs.cowrie.org/en/stable/docker/README.html)
- [Cowrie upstream configuration](https://github.com/cowrie/cowrie/blob/main/src/cowrie/data/etc/cowrie.cfg.dist)
- [Cowrie Docker build layout](https://github.com/cowrie/cowrie/blob/main/docker/Dockerfile)
- [OpenCanary settings](https://github.com/thinkst/opencanary/blob/master/opencanary/data/settings.json)
- [OpenCanary foreground launcher](https://github.com/thinkst/opencanary/blob/master/bin/opencanaryd)
- [Loki storage](https://grafana.com/docs/loki/latest/configure/storage/)
- [Loki filesystem limitations](https://grafana.com/docs/loki/latest/operations/storage/filesystem/)
- [Docker restart policies](https://docs.docker.com/engine/containers/start-containers-automatically/)
- [Compose schema](https://github.com/compose-spec/compose-spec/blob/main/schema/compose-spec.json)

Version tags checked for registry existence: cowrie/cowrie:3.1.4,
grafana/loki:3.7.9, grafana/grafana:12.4.16, grafana/alloy:v1.21.3,
python:3.12.13-slim-bookworm. OpenCanary PyPI version 0.9.10 was confirmed.
The 12.4.14 repair recorded an unverified Dependabot digest. On 2026-12-05,
Docker Hub listed the pinned 12.4.16 index and the `linux/amd64` manifest
`sha256:8876e99a8ead6e6bb1b8387ef323a2e9ce4aca4b164a079afb8b93f3c605ca5d`. [Tag record](https://hub.docker.com/v2/namespaces/grafana/repositories/grafana/tags/12.4.16)
Cowrie 3.1.4's registry digest and platform manifests were checked on 2026-11-04.
Image references are pinned in .env.example, Compose defaults and Dockerfile
defaults; docs/IMAGE_REFERENCES.json records the references and verification status.
Transitive package dependencies can change; target build records should capture
RepoDigests, pip freeze and dpkg-query output. The bundle is portable, not
a bit-reproducible offline image set. Review available security updates before use.
