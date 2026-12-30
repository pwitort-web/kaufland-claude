# kaufland-claude

Konektor MCP: konto sprzedawcy Kaufland dla Claude. Nie zmienia ofert, cen ani zamówień.
Jedyny zapis to zlecenie wygenerowania raportu.

Zmienne w Vercel (Production): `KAUFLAND_CLIENT_KEY`, `KAUFLAND_SECRET_KEY`,
`CONNECTOR_PASSWORD` (min. 16 znaków), `TOKEN_SECRET` (min. 32 znaki).
Po zmianie zmiennych: Redeploy. Adres konektora: `https://<projekt>.vercel.app/mcp`.
Test: `npm ci && npm test`.
