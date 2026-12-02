# Lance AUBE NOUVELLE ARCHIVES dans Docker Desktop et ouvre un lien public de test.
# Windows PowerShell 5.1 ou PowerShell 7. Utiliser lancer-test.cmd (double-clic).
# Les donnees sont conservees d'un lancement a l'autre ; le lien public change.
Set-Location -Path $PSScriptRoot

function Stop-WithError([string]$Message) {
  Write-Host ""
  Write-Host "ERREUR : $Message" -ForegroundColor Red
  exit 1
}

# Les commandes Docker passent par cmd.exe : PowerShell 5.1 transforme sinon les
# messages normaux de Docker (ecrits sur la sortie d'erreur) en erreurs.
function Invoke-Compose([string]$Arguments) {
  cmd /c "docker compose --env-file .env -f docker-compose.yml $Arguments"
  return $LASTEXITCODE
}

function New-Secret([int]$Length) {
  $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'.ToCharArray()
  $bytes = New-Object byte[] $Length
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  return -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Stop-WithError "Docker Desktop n'est pas installe (https://www.docker.com/products/docker-desktop/)."
}
cmd /c "docker info >NUL 2>&1"
if ($LASTEXITCODE -ne 0) { Stop-WithError "Docker ne repond pas : demarrez Docker Desktop, attendez qu'il soit pret, puis relancez." }

# 1. Secrets de cette installation, crees une seule fois (fichier ASCII, sans BOM).
if (-not (Test-Path .env)) {
  $lines = @(
    "# Cree par lancer-test le $(Get-Date -Format 'dd/MM/yyyy'). Secrets de CETTE installation : ne pas partager.",
    "POSTGRES_PASSWORD=$(New-Secret 32)",
    "AUBE_OWNER_PASSWORD=$(New-Secret 32)",
    "AUBE_APP_PASSWORD=$(New-Secret 32)",
    "IP_HASH_SALT=$(New-Secret 48)",
    "S3_ACCESS_KEY_ID=aube$(New-Secret 16)",
    "S3_SECRET_ACCESS_KEY=$(New-Secret 40)",
    "ADMIN_EMAIL=admin@aube-archives.test",
    "ADMIN_PASSWORD=$(New-Secret 20)",
    "APP_ORIGIN=https://en-attente.invalid"
  )
  Set-Content -Path .env -Value $lines -Encoding Ascii
  Write-Host "Fichier deploy\.env cree (mots de passe aleatoires)."
}
$config = @{}
foreach ($line in Get-Content .env) {
  if ($line -match '^([A-Z0-9_]+)=(.*)$') { $config[$Matches[1]] = $Matches[2] }
}

Write-Host ""
Write-Host "[1/4] Construction des images (la premiere fois : 10 a 30 minutes selon la connexion)..."
if ((Invoke-Compose "build") -ne 0) { Stop-WithError "construction des images impossible (voir les messages ci-dessus)." }

Write-Host ""
Write-Host "[2/4] Ouverture du lien public..."
Invoke-Compose "rm -sf tunnel" | Out-Null
if ((Invoke-Compose "up -d tunnel") -ne 0) { Stop-WithError "le tunnel ne demarre pas." }
$url = $null
for ($i = 0; $i -lt 60 -and -not $url; $i++) {
  $logs = cmd /c "docker compose --env-file .env -f docker-compose.yml logs tunnel 2>&1" | Out-String
  $found = [regex]::Matches($logs, 'https://[a-z0-9-]+\.trycloudflare\.com')
  if ($found.Count -gt 0) { $url = $found[$found.Count - 1].Value } else { Start-Sleep -Seconds 2 }
}
if (-not $url) { Stop-WithError "lien public non obtenu. Detail : docker compose -f deploy\docker-compose.yml logs tunnel" }
# L'API n'accepte les formulaires que depuis cette adresse (protection CSRF).
$lines = @(Get-Content .env | Where-Object { $_ -notmatch '^APP_ORIGIN=' }) + "APP_ORIGIN=$url"
Set-Content -Path .env -Value $lines -Encoding Ascii
Write-Host "Lien public : $url"

Write-Host ""
Write-Host "[3/4] Demarrage des services (base, stockage, antivirus, API, worker, portail)..."
if ((Invoke-Compose "up -d postgres valkey stockage antivirus migrations api worker web nginx") -ne 0) {
  Stop-WithError "demarrage impossible. Detail : docker compose -f deploy\docker-compose.yml ps"
}
$ready = $false
for ($i = 0; $i -lt 90 -and -not $ready; $i++) {
  try {
    $response = Invoke-WebRequest -Uri 'http://127.0.0.1:8080/api/health/ready' -UseBasicParsing -TimeoutSec 5
    $ready = ($response.StatusCode -eq 200)
  } catch { Start-Sleep -Seconds 5 }
}
if (-not $ready) { Stop-WithError "l'application ne repond pas. Detail : docker compose -f deploy\docker-compose.yml ps" }

Write-Host ""
Write-Host "[4/4] Compte administrateur..."
$adminArgs = "run --rm --no-deps -e AUBE_ADMIN_PASSWORD=$($config.ADMIN_PASSWORD) api node dist/scripts/create-admin.js --email $($config.ADMIN_EMAIL) --first-name Administrateur --last-name Archives --reset-password"
if ((Invoke-Compose $adminArgs) -ne 0) { Stop-WithError "creation du compte administrateur impossible." }

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  AUBE NOUVELLE ARCHIVES est en ligne pour les tests" -ForegroundColor Green
Write-Host ""
Write-Host "  Lien a partager : $url"
Write-Host "  Administration  : $url/admin"
Write-Host "    adresse       : $($config.ADMIN_EMAIL)"
Write-Host "    mot de passe  : $($config.ADMIN_PASSWORD)"
Write-Host ""
Write-Host "  Le lien fonctionne tant que ce PC et Docker Desktop restent allumes."
Write-Host "  L'antivirus telecharge ses signatures au premier lancement (jusqu'a"
Write-Host "  15 minutes) : les sujets deposes pendant ce temps sont traites ensuite."
Write-Host "  Arreter : double-cliquer arreter-test.cmd (les donnees sont conservees)."
Write-Host "============================================================" -ForegroundColor Green
Start-Process $url
