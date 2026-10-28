# Logowanie przez Google — konfiguracja

Aplikacja używa Google Identity Services: przeglądarka dostaje od Google **ID token**, wysyła go
do `POST /v1/auth/google`, API weryfikuje podpis przeciw kluczom Google i wydaje własną sesję.

Dlatego potrzebny jest tylko **Client ID**. Client secret nie jest używany i nie trzeba go nigdzie
wklejać — nie wykonujemy wymiany kodu autoryzacyjnego po stronie serwera.

Dopóki `GOOGLE_CLIENT_ID` nie jest ustawione, trasa `/v1/auth/google` **nie jest rejestrowana**
(zwraca 404), a przycisk w aplikacji jest ukryty. To celowe: bez client id nie da się sprawdzić,
czy token został wystawiony dla nas, więc trasa przyjmowałaby tokeny wystawione dla dowolnej
innej strony.

---

## 1. Projekt

[console.cloud.google.com](https://console.cloud.google.com/) → selektor projektu u góry →
**Nowy projekt** (albo wybierz istniejący). Nazwa dowolna, np. `zwrotka`.

## 2. Ekran zgody (Branding)

Menu → **Google Auth Platform** → **Branding**.

W starszym interfejsie to samo miejsce nazywa się **APIs & Services → OAuth consent screen**.
Obie ścieżki prowadzą do tych samych ustawień.

Wypełnij:

- **App name** — nazwa widoczna w okienku Google, np. `Zwrotka`
- **User support email** — twój adres
- **Developer contact information** — twój adres

Zapisz. Logo i link do polityki prywatności nie są teraz potrzebne (będą dopiero przy
publikacji dla wszystkich).

## 3. Odbiorcy (Audience)

Menu → **Google Auth Platform** → **Audience**.

- **User type**: `External`
- **Publishing status** zostanie `Testing`

> **To jest najczęstsza przyczyna „logowanie nie działa".** W trybie `Testing` zalogować się mogą
> **wyłącznie konta dodane jako testowe**. W sekcji **Test users** kliknij **Add users** i dodaj
> swój własny adres Gmail — oraz adresy pozostałych programistów.

Limit to 100 kont testowych. Gdy aplikacja ma być dostępna dla wszystkich, wrócisz tu i klikniesz
**Publish app**; dla zakresów `openid`, `email` i `profile` (tylko takie używamy) Google nie
wymaga weryfikacji aplikacji.

## 4. Client ID

Menu → **Google Auth Platform** → **Clients** → **Create client**.

W starszym interfejsie: **APIs & Services → Credentials → Create credentials → OAuth client ID**.

- **Application type**: `Web application`
- **Name**: dowolna, np. `Zwrotka PWA` (widzisz ją tylko ty w konsoli)

**Authorized JavaScript origins** — to jedyne pole, które ma znaczenie. Dodaj:

```
http://localhost:5174
```

a później, przy wdrożeniu, także domenę produkcyjną aplikacji, np.:

```
https://app.zwrotka.pl
```

**Authorized redirect URIs** — **zostaw puste.** Nie robimy przekierowań; Google oddaje token
przez callback w JavaScripcie. Dodawanie tu czegokolwiek nic nie zmienia.

Kliknij **Create** i skopiuj **Client ID** — wygląda tak:

```
123456789012-abc123def456ghi789jkl.apps.googleusercontent.com
```

## 5. Wklejenie w projekcie

Client ID trafia w **dwa** miejsca, bo backend i frontend czytają zmienne z osobnych plików.

**`.env` w katalogu repo** — dla API:

```bash
GOOGLE_CLIENT_ID=123456789012-abc123def456ghi789jkl.apps.googleusercontent.com
```

**`apps/app/.env.local`** — dla przeglądarki. Vite czyta zmienne z katalogu aplikacji, nie z
korzenia repo, więc wpisanie tego do głównego `.env` **nie zadziała**:

```bash
VITE_GOOGLE_CLIENT_ID=123456789012-abc123def456ghi789jkl.apps.googleusercontent.com
```

Ta sama wartość w obu plikach. Client ID jest publiczny — ląduje w kodzie strony i nie jest
sekretem, ale `.env.local` i tak jest w `.gitignore`.

## 6. Restart

API czyta `.env` przy starcie procesu, więc `tsx watch` samo tego nie podniesie:

```bash
# zatrzymaj i uruchom ponownie
set -a; . ./.env; set +a
pnpm --filter @bottlemap/api dev
```

Vite podmienia `VITE_*` przy starcie, więc dev server aplikacji też trzeba przeładować.

## 7. Sprawdzenie

W logu API przy starcie **nie powinno** być linii:

```
GOOGLE_CLIENT_ID is not set — sign-in with Google is disabled
```

Trasa ma odpowiadać `401` (a nie `404`) na byle jaki token:

```bash
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://localhost:3000/v1/auth/google \
  -H 'content-type: application/json' -d '{"idToken":"cokolwiek-dlugiego-16-znakow"}'
# 401 = trasa działa i weryfikuje; 404 = brak GOOGLE_CLIENT_ID
```

Potem w aplikacji: `http://localhost:5174` → **Konto** → sekcja **Logowanie** → przycisk Google.
Po zalogowaniu w tym miejscu pojawi się „Zalogowano przez Google jako …".

---

## Gdy nie działa

**`Error 400: redirect_uri_mismatch` albo `origin_mismatch`** — origin w konsoli musi zgadzać się
**dokładnie**: schemat, host i port, bez ukośnika na końcu i bez ścieżki. `http://localhost:5174/`
i `http://localhost:5174/account` są nieprawidłowe.

**Otwierasz przez `127.0.0.1`, a w konsoli masz `localhost`** — dla Google to dwa różne originy.
Używaj w przeglądarce tego samego, co wpisałeś w konsoli.

**Przycisk się nie pokazuje** — brak `VITE_GOOGLE_CLIENT_ID` w `apps/app/.env.local` albo dev
server nie został przeładowany. Komponent celowo nie renderuje nic, gdy client id nie jest
ustawione.

**Okienko Google mówi, że dostęp jest zablokowany / aplikacja nie jest zweryfikowana** — twoje
konto nie jest na liście **Test users** (punkt 3).

**Zmiany w konsoli nie działają od razu** — Google propaguje nowe originy do kilku minut.

**`401 INVALID_GOOGLE_TOKEN` po poprawnym zalogowaniu w Google** — client id w `.env` (API) różni
się od tego w `apps/app/.env.local` (przeglądarka). API sprawdza, czy `aud` tokena równa się
*jego* client id, więc obie wartości muszą być identyczne.

**Logowanie wymaga internetu** — skrypt Google Identity Services jest pobierany z
`accounts.google.com`. Reszta aplikacji działa offline, logowanie nie.
