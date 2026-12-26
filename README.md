# Vinkjeller

Vinkjeller som PWA, på norsk: drikkevinduer, distrikter, drikkelogg og vinrom i 3D.

Data ligger i Supabase bak innlogging, med en kopi på enheten til du logger ut. Repoet inneholder ingen vinliste og ingen hemmeligheter. Nøkkelen i `boot.js` er den offentlige; tilgangen styres av reglene i `supabase/vinkjeller.sql`.

Claude-funksjonene går gjennom `supabase/functions/vinkjeller-ai`. API-nøkkelen ligger som hemmeligheten `VINKJELLER_CLAUDE_KEY` i Supabase.

Bruker three.js og supabase-js (MIT) og skriftene Figtree og Young Serif (SIL OFL 1.1).
