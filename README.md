# PanditCall

Pandit aur graahak ke liye call link banane, call room kholne aur hisaab rakhne ka app.
Ek hi web app, teen hisse: **admin dashboard**, **call room**, **call history**.

Koi server nahi, koi database nahi, koi mahina-shulk nahi. Sab kuch phone me save hota hai.

---

## Kya kya hai

**1. Admin dashboard (`index.html`)**
- Pandit ka naam, graahak ka naam, tareekh, samay, avadhi (15/30/45/60 ya apni) aur call type (audio/video)
- **Generate Call Link**: ek unique link banta hai
- **Copy** aur **WhatsApp par bhejo** (WhatsApp khulta hai, chat aap chunte ho)
- Neeche aaj ke links

**2. Call room (`call.html`)**
- Link kholte hi room dikhta hai, bina login, bina number
- Camera aur mic ki permission maangta hai, apna preview dikhata hai
- Mic aur camera ke toggle
- Timer room khulte hi chalu, samay poora hote hi room khud band
- Link ka apna window hai: samay se 15 minute pehle khulta hai, aur avadhi ke 10 minute baad hamesha ke liye band
- Jo call ek baar khatam ho gayi, wo link us phone par dobara nahi khulta

**3. Call history**
- Har link apne aap save hota hai: tareekh, samay, pandit, graahak, avadhi, audio/video, status
- Filter: Sab / Completed / Missed
- **CSV** download (Excel me seedha khulta hai)

---

## Abhi kya asli hai, kya baaki hai

| Cheez | Abhi |
|---|---|
| Link banna, copy, WhatsApp share | asli |
| Call room, camera preview, mic/cam toggle | asli (browser ka apna camera) |
| Countdown timer, samay poora hote hi cut | asli |
| Link ka expire hona | asli |
| History + CSV | asli |
| **Doosre side se aawaz/video aana** | **nahi** — Agora judne ke baad |

Doosre side ka video abhi nahi aata kyunki WebRTC service (Agora) nahi judi hai. Room me saaf likha hai:
"Call service baad me judega". Kuch bhi jhoot me "connected" nahi dikhata.

**Agora judne par (agle step):** Settings me App ID daalna, aur `assets/call.js` ke upar wala TODO block bhar dena.
Agora Console me project banate waqt **Testing mode** chuno (sirf App ID, token nahi) — tab token server ki zarurat nahi padti.
Free plan me har mahine 10,000 RTC minute milte hain.

---

## Install (phone par)

1. Chrome me site kholo
2. Menu (⋮) → **Add to Home screen**
3. Icon ban jayega, browser kholne ki zarurat nahi

---

## History ke baare me ek sach

Call pandit ji ke aur graahak ke phone par hoti hai, aapke phone par nahi. Bina server ke aapka phone
yeh nahi jaan sakta ki doosri taraf se kitne minute baat hui. Isliye:

- booking, samay, avadhi, type — sab apne aap save hota hai
- samay nikalne ke baad status **Pending** aata hai
- ek tap: **Hui ✓** ya **Nahi** — usi se Completed / Missed ban jata hai

Poora automatic chahiye to ek chhota free server (Cloudflare Worker) lagega; tab asli duration aur
server-side expiry dono ho sakte hain.

---

## Files

```
index.html            admin dashboard
call.html             call room
assets/app.css        design
assets/admin.js       link, history, CSV, settings
assets/call.js        call room, timer, expiry  (Agora TODO sabse upar)
assets/fonts/         Inter
icons/                PWA icons
manifest.webmanifest  PWA
sw.js                 offline cache
```

## Publish (GitHub Pages)

Repo public hona chahiye (free plan). Settings → Pages → Branch: `main`, folder `/ (root)`.
Site: `https://<username>.github.io/panditcall/`

Naya version: files update karo, `sw.js` me `CACHE` ka naam badal do (`panditcall-v2`), phir push.

---

PanditCall v1.0 · Made by Vishal
