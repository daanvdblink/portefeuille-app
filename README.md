# Portefeuille-app

Losse versie van Daans portefeuille-dashboard. De gegevens in `data/` zijn versleuteld
(ECDH P-256 + AES-GCM); alleen met de persoonlijke link zijn ze te lezen.

Bijwerken: `python3 tools/encrypt.py <map-met-csv>` en de `.enc`-bestanden committen.
