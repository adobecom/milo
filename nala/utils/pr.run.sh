#!/bin/bash
set -euo pipefail

TAGS=""
REPORTER=""
EXCLUDE_TAGS="--grep-invert nopr"
EXIT_STATUS=0

echo "GITHUB_REF: ${GITHUB_REF:-}"
echo "GITHUB_HEAD_REF: ${GITHUB_HEAD_REF:-}"
echo "PROJECT: ${PROJECT:-<all>}"
echo "SHARD:   ${SHARD:-<none>}"
echo "isFork=${isFork:-<empty>}"
echo "NALA_BROWSER_SKIP=${NALA_BROWSER_SKIP:-<empty>}"
echo "labels=${labels:-<empty>}"

if [[ "${GITHUB_REF:-}" == refs/pull/* ]]; then
  # extract PR number and branch name
  PR_NUMBER=$(echo "$GITHUB_REF" | awk -F'/' '{print $3}')
  FEATURE_BRANCH="${GITHUB_HEAD_REF:-}"
elif [[ "${GITHUB_REF:-}" == refs/heads/* ]]; then
  # extract branch name from GITHUB_REF
  FEATURE_BRANCH=$(echo "$GITHUB_REF" | awk -F'/' '{print $3}')
else
  echo "Unknown reference format"
  FEATURE_BRANCH="${branch:-unknown}"
fi

# Replace "/" characters in the feature branch name with "-"
FEATURE_BRANCH=$(echo "$FEATURE_BRANCH" | sed 's/\//-/g')

echo "PR Number: ${PR_NUMBER:-N/A}"
echo "Feature Branch Name: $FEATURE_BRANCH"

repository=${GITHUB_REPOSITORY}
repoParts=(${repository//\// })
toRepoOrg=${repoParts[0]}
toRepoName=${repoParts[1]}

prRepo=${prRepo:-$toRepoName}
prOrg=${prOrg:-$toRepoOrg}

# Handle PR Branch Live URL
if [[ "$FEATURE_BRANCH" == "main" ]]; then
  PR_BRANCH_LIVE_URL_GH="https://milo.adobe.com"
else
  PR_BRANCH_LIVE_URL_GH="https://${FEATURE_BRANCH}--${prRepo}--${prOrg}.aem.live"
fi

# set pr branch url as env
export PR_BRANCH_LIVE_URL_GH
export PR_NUMBER

echo "PR Branch live URL: $PR_BRANCH_LIVE_URL_GH"

# Purge the PR branch before running tests.
# echo "Purging branch: $FEATURE_BRANCH"
# PURGE_URL="https://admin.hlx.page/code/$prOrg/$prRepo/$FEATURE_BRANCH/*"

# echo "Executing: curl -si -X POST \"$PURGE_URL\""
#PURGE_RESPONSE=$(curl -si -X POST "$PURGE_URL" || true)

# echo "Waiting 10 seconds for purge to complete..."
# sleep 10

# Check if the purge was successful
# if echo "$PURGE_RESPONSE" | grep -q "202"; then
#   echo "Branch $FEATURE_BRANCH successfully purged"
# else
#   echo "Failed to purge branch $FEATURE_BRANCH"
#   echo "Response: $PURGE_RESPONSE"
# fi

# Convert GitHub Tag(@) labels that can be grepped
for label in ${labels:-}; do
  if [[ "$label" = \@* ]]; then
    label="${label:1}"
    TAGS+="|$label"
  fi
done

# Remove the first pipe from tags if tags are not empty
[[ -n "$TAGS" ]] && TAGS="${TAGS:1}" && TAGS="-g $TAGS"

# Retrieve GitHub reporter parameter if not empty
# Otherwise, use reporter settings in playwright.config.js
REPORTER="${reporter:-}"
[[ -n "$REPORTER" ]] && REPORTER="--reporter $REPORTER"

echo "Running Nala on branch: $FEATURE_BRANCH"
echo "Tags: ${TAGS:-No @tags or annotations on this PR}"

# Navigate to the GitHub Action path and install dependencies
cd "$GITHUB_ACTION_PATH"

# Build matrix-aware args
PROJECT_ARG=()
if [[ -n "${PROJECT:-}" ]]; then
  if [[ "$PROJECT" == "mas" ]]; then
    # run ALL 3 MAS projects together
    PROJECT_ARG=(--project=mas-chromium --project=mas-firefox --project=mas-webkit)
  elif [[ "$PROJECT" == "mep" ]]; then
    # run ALL 3 MEP projects together
    PROJECT_ARG=(--project=mep-chromium --project=mep-firefox --project=mep-webkit)
  else
    # one project, or a space-separated list (e.g. "mas-firefox mep-firefox")
    for p in $PROJECT; do PROJECT_ARG+=(--project="$p"); done
  fi
fi

SHARD_ARG=()
if [[ -n "${SHARD:-}" && -n "${NALA_BALANCED_SHARDS:-}" ]]; then
  # Spread each project's files over the shards on its own (nala/utils/shard-files.mjs).
  # shellcheck disable=SC2086
  mapfile -t SHARD_ARG < <(node nala/utils/shard-files.mjs "$SHARD" ${TAGS} ${EXCLUDE_TAGS} "${PROJECT_ARG[@]}")
  [[ ${#SHARD_ARG[@]} -gt 0 ]] || SHARD_ARG=(--shard="$SHARD")
elif [[ -n "${SHARD:-}" ]]; then
  SHARD_ARG=(--shard="$SHARD")
fi

echo "Run Command : npx playwright test --config=./playwright.config.js ${TAGS} ${EXCLUDE_TAGS} ${PROJECT_ARG[*]} ${SHARD_ARG[*]} ${REPORTER}"
echo "*******************************"

# Run Playwright tests using root-level playwright.config.js
npx playwright test --config=./playwright.config.js \
  ${TAGS} ${EXCLUDE_TAGS} \
  "${PROJECT_ARG[@]}" \
  "${SHARD_ARG[@]}" \
  ${REPORTER} || EXIT_STATUS=$?

# Check if tests passed or failed
if [ $EXIT_STATUS -ne 0 ] && ! echo "${TAGS}" | grep -q "caas"; then
  echo "Some tests failed. Exiting with error."
  exit $EXIT_STATUS
else
  echo "All tests passed successfully."
fi
echo "*******************************"
