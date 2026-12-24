# Documentation development

Use Python 3.12. Run `pdm install` and `pdm run docs-serve` from this repository. Edit Markdown in `docs/src/`. Keep the existing `mkdocs.yml` navigation and the project URL. Zensical reads the YAML directly. Use `pdm run docs-build` for a clean strict build into `docs/dist/` and `python scripts/check_docs.py docs/dist memo-architect` to check local links and anchors.

Keep application builds and documentation releases independent. The review workflow checks the site without a deployment token. A merge into main updates the Pages artifact after approval. Keep the organization domain and repository path unchanged.

For rollback, revert the migration commit on a review branch, restore the previous lock with that commit and rerun the documentation workflow. If production serving is interrupted, redeploy the last successful Pages artifact while the revert is reviewed. No DNS change is needed.
