# PanditCall

Pandit aur graahak ke liye call link banane, call room kholne aur hisaab rakhne ka app.
Ek hi web app, teen hisse: **admin dashboard**, **call room**, **call history**.

Aawaz aur video **Agora** se jaate hain (browser ka WebRTC). Koi apna server nahi, koi database nahi,
koi mahina-shulk nahi. Link, history, settings — sab kuch phone me save hota hai.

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
- **Asli call**: dono side Agora se jude, doosre side ka video bade seat me, apna chhote preview me
- Mic aur camera ke toggle
- Timer room khulte hi chalu, samay poora hote hi room khud band (channel chhod kar, link dead)
- Link ka apna window hai: samay se 15 minute pehle khulta hai, aur avadhi ke 10 minute baad hamesha ke liye band
- Jo call ek baar khatam ho gayi, wo link us phone par dobara nahi khulta

**3. Call history**
- Har link apne aap save hota hai: tareekh, samay, pandit, graahak, avadhi, audio/video, status
- Filter: Sab / Completed / Missed
- **CSV** download (Excel me seedha khulta hai)

---

## Ek baar ka setup: Agora App ID

Call judne ke liye Agora App ID chahiye. Ye aapko khud lena hai (main account nahi bana sakta):

1. [console.agora.io](https://console.agora.io) par account banao (free)
2. Naya project banao aur **Testing mode** chuno (sirf App ID, token nahi)
3. Project ka **App ID** copy karo
4. App me **Settings** tab → **Agora App ID** me paste karo → **Save karo**

Free plan me har mahine 10,000 RTC minute milte hain (audio + video milaakar).

App ID daalne se pehle: dashboard par peeli patti dikhti hai, Generate button kaam nahi karta,
aur call room me saaf likha aata hai ki App ID chahiye — jhoot me "connected" kuch nahi dikhta.
App ID galat ho to room "App ID galat lag raha hai" bolta hai, chup-chaap load hota rehta nahi.

**Do baatein jo jaanni chahiye:**
- App ID link ke andar chala jaata hai, aur link WhatsApp par jaata hai. Yani jise link mila use App ID
  dikh sakta hai. Testing mode me App ID se koi bhi us channel me aa sakta hai. Ghar-pariwar ke kaam ke liye
  theek hai; bahar ke logon ko link dena ho to token server (chhota free Cloudflare Worker) lagega.
- Testing mode Agora ke niyam se sirf testing ke liye hai. Bahut zyada public use se pehle token server
  banana behtar hai.

---

## Abhi kya test hua, kya baaki hai

| Cheez | Haal |
|---|---|
| Link banna, copy, WhatsApp share | test hua |
| App ID na ho to saaf message + Settings ka button | test hua |
| App ID galat ho to "App ID galat lag raha hai" | test hua (galat App ID se asli Agora tak) |
| Room ke states: jud raha / intezaar / jud gaya / reconnect / fail | test hua |
| Timer poora hote hi room band, link dead | test hua |
| Offline par app khulta hai (PWA cache) | test hua |
| **Do phone par asli aawaz aur video** | **baaki** — pehla asli test aapke App ID aur do phone par |

Do phone wala test hi asli saboot hai. Wahan tak kuch bhi "chal raha hai" nahi kaha gaya.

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
assets/call.js        call room: Agora join, tracks, states, timer, expiry
assets/fonts/         Inter
icons/                PWA icons
manifest.webmanifest  PWA
sw.js                 offline cache
```

## Publish (GitHub Pages)

Repo public hona chahiye (free plan). Settings → Pages → Branch: `main`, folder `/ (root)`.
Site: `https://<username>.github.io/panditcall/`

Naya version: files update karo, `sw.js` me `CACHE` ka naam badal do (`panditcall-v1.2`), phir push.

---

PanditCall v1.1 · Made by Vishal
