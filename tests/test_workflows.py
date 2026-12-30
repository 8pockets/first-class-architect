from pathlib import Path

import yaml


CI_PATH = Path(".github/workflows/ci.yml")
PAGES_PATH = Path(".github/workflows/pages.yml")
REGRESSION_PATH = Path(".github/workflows/regression.yml")


def _workflow(path: Path) -> dict[str, object]:
    loaded = yaml.load(path.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
    assert isinstance(loaded, dict)
    return loaded


def test_ci_runs_for_pull_requests_without_write_permissions() -> None:
    workflow = _workflow(CI_PATH)
    triggers = workflow["on"]

    assert isinstance(triggers, dict)
    assert "pull_request" in triggers
    assert workflow["permissions"] == {"contents": "read"}
    text = CI_PATH.read_text(encoding="utf-8")
    assert "pages: write" not in text
    assert "id-token: write" not in text
    assert "uv sync --locked --group dev" in text
    assert "uv run --locked python -m pytest" in text
    assert "node --test tests/*.test.mjs" in text
    for script in ("catalog.js", "answer-history.js", "research.js"):
        assert f"node --check principle_catalog/static/{script}" in text
    assert "--frozen" not in text


def test_fixed_catalog_jobs_do_not_supply_release_assets():
    fixed = _workflow(REGRESSION_PATH)
    assert fixed["permissions"] == {"contents": "read"}
    steps = fixed["jobs"]["test"]["steps"]
    assert not any("upload" in step.get("uses", "") for step in steps)
    checkout = next(step for step in steps if step["name"] == "Checkout")
    assert checkout["with"]["fetch-depth"] == "0"
    commands = [step.get("run", "") for step in steps]
    restore = commands.index('git restore --source="$FIXTURE_COMMIT" --worktree -- data')
    assert len(steps[restore]["env"]["FIXTURE_COMMIT"]) == 40
    assert restore < commands.index("uv run --locked python -m pytest -m fixed_catalog")
    browser = next(n for n, command in enumerate(commands) if "npm run test:pwa" in command)
    build = next(n for n, command in enumerate(commands) if "build --target workers" in command)
    assert restore < build < browser
    assert steps[build]["if"] == steps[browser]["if"] == "inputs.browser"

    for path, job_name in ((CI_PATH, "catalog"), (PAGES_PATH, "build")):
        jobs = _workflow(path)["jobs"]
        assert jobs["regression"]["uses"] == f"./{REGRESSION_PATH}"
        assert "with" not in jobs["regression"]
        live = jobs[job_name]["steps"]
        assert not any("git restore" in step.get("run", "") for step in live)
        assert any(step.get("run") == 'uv run --locked python -m pytest -m "not fixed_catalog"' for step in live)
        assert any("principle_catalog validate" in step.get("run", "") for step in live)


def test_ci_runs_each_pwa_browser_in_its_own_job():
    browser = _workflow(CI_PATH)["jobs"]["browser"]
    assert browser["uses"] == f"./{REGRESSION_PATH}"
    assert sorted(browser["strategy"]["matrix"]["browser"]) == ["chromium", "webkit"]
    assert browser["strategy"]["fail-fast"] == "false"
    assert browser["with"]["browser"] == "${{ matrix.browser }}"

    fixed = _workflow(REGRESSION_PATH)
    assert fixed["on"]["workflow_call"]["inputs"]["browser"]["default"] == ""
    steps = fixed["jobs"]["test"]["steps"]
    pwa = next(step for step in steps if "npm run test:pwa" in step.get("run", ""))
    assert pwa["env"]["ENGINE"] == "${{ inputs.browser }}"
    assert 'playwright install --with-deps "$ENGINE"' in pwa["run"]
    assert "--test-name-pattern=^${ENGINE}$" in pwa["run"]


def test_ci_requires_current_catalog_fixed_scenarios_and_browser_before_deploy():
    jobs = _workflow(CI_PATH)["jobs"]
    gate = jobs["validate"]
    assert gate["if"] == "always()"
    assert set(gate["needs"]) == {"catalog", "regression", "browser"}
    for job in gate["needs"]:
        assert "needs" not in jobs[job]
        assert 'test "${{ needs.' + job + '.result }}" = success' in gate["steps"][0]["run"]
    assert jobs["deploy-production"]["needs"] == "validate"
    upload = next(step for step in jobs["catalog"]["steps"] if "upload-artifact" in step.get("uses", ""))
    assert upload["with"]["path"].splitlines() == ["_site-worker/", "_site-worker-records.json"]
    download = next(step for step in jobs["deploy-production"]["steps"] if "download-artifact" in step.get("uses", ""))
    assert download["with"]["path"] == "."


def test_pages_deploys_only_main_and_separates_permissions() -> None:
    workflow = _workflow(PAGES_PATH)
    triggers = workflow["on"]
    jobs = workflow["jobs"]

    assert isinstance(triggers, dict)
    assert triggers["push"]["branches"] == ["main"]
    assert isinstance(jobs, dict)
    assert jobs["build"]["if"] == "github.ref == 'refs/heads/main'"
    assert jobs["deploy"]["if"] == "github.ref == 'refs/heads/main'"
    assert jobs["build"]["permissions"] == {
        "contents": "read",
        "pages": "read",
    }
    assert jobs["deploy"]["permissions"] == {
        "pages": "write",
        "id-token": "write",
    }
    assert set(jobs["deploy"]["needs"]) == {"build", "regression"}
    build_steps = jobs["build"]["steps"]
    for script in ("catalog.js", "answer-history.js", "research.js"):
        assert any(
            f"node --check principle_catalog/static/{script}" in step.get("run", "").splitlines()
            for step in build_steps
        )
    assert any(
        step.get("run") == "node --test tests/*.test.mjs"
        for step in build_steps
    )


def test_pages_uses_pinned_actions_and_no_auth_secrets() -> None:
    text = PAGES_PATH.read_text(encoding="utf-8")

    assert "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1" in text
    assert "actions/setup-python@5fda3b95a4ea91299a34e894583c3862153e4b97" in text
    assert "actions/configure-pages@45bfe0192ca1faeb007ade9deae92b16b8254a0d" in text
    assert "actions/upload-pages-artifact@fc324d3547104276b827a68afc52ff2a11cc49c9" in text
    assert "actions/deploy-pages@cd2ce8fcbc39b97be8ca5fce6e763baed58fa128" in text
    assert "CODEX_AUTH_JSON" not in text
    assert "CODEX_AUTH_SECRET_WRITER_TOKEN" not in text
    assert "auth.json" not in text
    assert "secrets." not in text
    assert "contents: write" not in text
    assert "issues: write" not in text
    assert "uv sync --locked --group dev" in text
    assert "uv run --locked python -m principle_catalog validate" in text
    assert "--frozen" not in text


def test_ci_and_pages_reject_changes_to_existing_print_numbers() -> None:
    for path, job_name in ((CI_PATH, "catalog"), (PAGES_PATH, "build")):
        workflow = _workflow(path)
        steps = workflow["jobs"][job_name]["steps"]
        checkout = next(step for step in steps if step.get("name") == "Checkout")
        assert checkout["with"]["fetch-depth"] == "0"
        previous = next(
            step for step in steps if step.get("name") == "Read previous print registry"
        )
        expected_sha = (
            "${{ github.event.pull_request.base.sha || github.event.before }}"
            if path == CI_PATH
            else "${{ github.event.before }}"
        )
        assert previous["env"]["PREVIOUS_SHA"] == expected_sha
        assert 'previous_sha="${PREVIOUS_SHA:-HEAD^}"' in previous["run"]
        text = path.read_text(encoding="utf-8")
        assert 'git show "${previous_sha}:data/principles/steel/manifest.yaml"' in text
        assert (
            "uv run --locked python -m principle_catalog verify-print-registry "
            '--previous "${RUNNER_TEMP}/previous-manifest.yaml"'
            in text
        )


def test_ci_and_pages_preserve_every_issued_question_edition() -> None:
    for path, job_name in ((CI_PATH, "catalog"), (PAGES_PATH, "build")):
        workflow = _workflow(path)
        steps = workflow["jobs"][job_name]["steps"]
        previous = next(
            step for step in steps if step.get("name") == "Read previous question editions"
        )
        expected_sha = (
            "${{ github.event.pull_request.base.sha || github.event.before }}"
            if path == CI_PATH
            else "${{ github.event.before }}"
        )
        assert previous["env"]["PREVIOUS_SHA"] == expected_sha
        text = path.read_text(encoding="utf-8")
        assert (
            'git cat-file -e "${previous_sha}:'
            'data/principles/steel/question-editions.yaml"'
            in text
        )
        assert (
            'git show "${previous_sha}:'
            'data/principles/steel/question-editions.yaml"'
            in text
        )
        assert (
            "uv run --locked python -m principle_catalog verify-question-editions "
            '--previous "${RUNNER_TEMP}/previous-question-editions.yaml"'
            in text
        )


def test_ci_and_pages_preserve_identity_and_migration_history() -> None:
    for path, job_name in ((CI_PATH, "catalog"), (PAGES_PATH, "build")):
        workflow = _workflow(path)
        steps = workflow["jobs"][job_name]["steps"]
        previous = next(
            step for step in steps if step.get("name") == "Read previous identity history"
        )
        expected_sha = (
            "${{ github.event.pull_request.base.sha || github.event.before }}"
            if path == CI_PATH
            else "${{ github.event.before }}"
        )
        assert previous["env"]["PREVIOUS_SHA"] == expected_sha
        text = path.read_text(encoding="utf-8")
        assert "for filename in identities.yaml migration.yaml; do" in text
        assert (
            'git cat-file -e "${previous_sha}:'
            'data/principles/steel/${filename}"'
            in text
        )
        assert (
            'git show "${previous_sha}:'
            'data/principles/steel/${filename}"'
            in text
        )
        assert (
            "uv run --locked python -m principle_catalog verify-identity-history "
            '--previous-identities "${RUNNER_TEMP}/previous-identities.yaml" '
            '--previous-migration "${RUNNER_TEMP}/previous-migration.yaml"'
            in text
        )


def test_ci_and_pages_preserve_every_coverage_tier_scheme() -> None:
    for path, job_name in ((CI_PATH, "catalog"), (PAGES_PATH, "build")):
        workflow = _workflow(path)
        steps = workflow["jobs"][job_name]["steps"]
        previous = next(
            step for step in steps if step.get("name") == "Read previous coverage tiers"
        )
        expected_sha = (
            "${{ github.event.pull_request.base.sha || github.event.before }}"
            if path == CI_PATH
            else "${{ github.event.before }}"
        )
        assert previous["env"]["PREVIOUS_SHA"] == expected_sha
        text = path.read_text(encoding="utf-8")
        assert (
            'git cat-file -e "${previous_sha}:'
            'data/principles/steel/coverage-tiers.yaml"'
            in text
        )
        assert (
            'git show "${previous_sha}:'
            'data/principles/steel/coverage-tiers.yaml"'
            in text
        )
        assert (
            "uv run --locked python -m principle_catalog verify-coverage-tiers "
            '--previous "${RUNNER_TEMP}/previous-coverage-tiers.yaml"'
            in text
        )
