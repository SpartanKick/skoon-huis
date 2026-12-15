# Promotes dev to main safely.
#   1. Checks the code has no syntax errors.
#   2. Saves the current main as a backup tag (backup/main-DATE-SHA) and pushes it.
#   3. Merges dev into main and pushes (GitHub Pages then publishes main).
# Run from the dev branch with everything committed:   .\scripts\promote.ps1
$ErrorActionPreference = 'Stop'

$branch = git branch --show-current
if ($branch -ne 'dev') { throw "Run this from the dev branch. You are on '$branch'." }
if (git status --porcelain) { throw 'You have uncommitted changes. Commit or stash them first.' }

git fetch origin --tags
git pull --ff-only origin dev

Write-Host 'Checking scripts...'
foreach ($f in Get-ChildItem -Path . -Filter *.js -File) {
    node --check $f.FullName
    if ($LASTEXITCODE -ne 0) { throw "Syntax check failed in $($f.Name). Fix it on dev before promoting." }
}

$stamp = Get-Date -Format 'yyyy-MM-dd-HHmm'
$old = (git rev-parse --short origin/main).Trim()
$tag = "backup/main-$stamp-$old"
git tag -a $tag origin/main -m "Backup of main before promoting dev (was $old)"
git push origin $tag

git checkout main
git pull --ff-only origin main
git merge --no-ff dev -m "Promote dev to main ($stamp)"
if ($LASTEXITCODE -ne 0) { git merge --abort; git checkout dev; throw 'The merge had conflicts and was cancelled. main is unchanged.' }
git push origin main
git checkout dev

Write-Host ''
Write-Host "Done. The previous main is saved as the tag: $tag"
Write-Host "To go back to it:  git checkout main; git reset --hard $tag; git push --force-with-lease origin main"
