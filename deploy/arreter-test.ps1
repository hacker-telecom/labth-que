# Arrete AUBE NOUVELLE ARCHIVES. Les donnees (base, fichiers) sont conservees.
Set-Location -Path $PSScriptRoot
cmd /c "docker compose --env-file .env -f docker-compose.yml down"
if ($LASTEXITCODE -ne 0) { Write-Host "ERREUR : arret impossible (Docker est-il demarre ?)." -ForegroundColor Red; exit 1 }
Write-Host "Arrete. Donnees conservees ; relancez avec lancer-test.cmd."
