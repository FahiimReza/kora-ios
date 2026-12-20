param(
  [Parameter(Position = 0)]
  [string]$Message = "chore: update Kora iOS app"
)

$ErrorActionPreference = "Stop"

Write-Host "==> Checking git repository..." -ForegroundColor Cyan
if (-not (Test-Path ".git")) {
  throw "This folder is not a git repository yet. Run 'git init' and add your 'origin' remote first."
}

$remoteUrl = (git remote get-url origin 2>$null)
if (-not $remoteUrl) {
  throw "No 'origin' remote configured. Run: git remote add origin https://github.com/<user>/<repo>.git"
}

Write-Host "==> Running typecheck and tests..." -ForegroundColor Cyan
npm run typecheck
if ($LASTEXITCODE -ne 0) { throw "TypeScript check failed." }

npm test
if ($LASTEXITCODE -ne 0) { throw "Unit tests failed." }

Write-Host "==> Staging changes..." -ForegroundColor Cyan
git add -A

$status = git status --porcelain
if (-not $status) {
  Write-Host "Nothing to commit. Working tree is clean." -ForegroundColor Yellow
  exit 0
}

Write-Host "==> Committing: $Message" -ForegroundColor Cyan
git commit -m $Message
if ($LASTEXITCODE -ne 0) { throw "git commit failed." }

Write-Host "==> Pushing to origin main..." -ForegroundColor Cyan
git push -u origin main
if ($LASTEXITCODE -ne 0) { throw "git push failed." }

# Derive GitHub Actions URL from remote URL
$repoPath = $remoteUrl -replace '^git@github\.com:', '' -replace '^https://github\.com/', '' -replace '\.git$', ''
$actionsUrl = "https://github.com/$repoPath/actions"

Write-Host ""
Write-Host "Pushed successfully! iOS IPA build triggered." -ForegroundColor Green
Write-Host "Actions URL: $actionsUrl" -ForegroundColor Green
