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

## Ek baar ka setup: Agora App ID + App Certificate

Call judne ke liye Agora chahiye. Account aapko khud banana hai (main nahi bana sakta):

1. [console.agora.io](https://console.agora.io) par account banao (free, card nahi lagta)
2. Project banao
3. Project card par **Manage credentials** kholo. Wahan do cheezein dikhengi: **App ID** aur
   **Primary certificate**
4. App me **Settings** tab kholo aur dono paste karo: App ID aur App Certificate. **Save karo**

Free plan me har mahine 10,000 RTC minute milte hain (audio + video milaakar).

### Certificate aur token ka hisaab

- **App Certificate sirf aapke phone me rehta hai.** Kisi link me, kisi file me, kahin nahi jaata.
- Jab aap **Generate Call Link** dabate ho, app usi waqt us call ke liye ek **token** banata hai
  (us room ka naam, dono side ke liye ek hi, aur samay ki seema) aur wahi token link me jaata hai.
- Token ki expiry = call ka ant + 10 minute, yani link ke band hone ke saath hi token bhi khatam.
- Isliye jo link bana hai wo sirf usi call ke liye kaam karta hai. Purane link ka token khatam hone par
  room saaf bolta hai: "Link ka time khatam".
- App ID aur certificate dono ke bina dashboard link nahi banata; peeli patti Settings par bhejti hai.

**Ek baat saaf samajh lo:** token ke andar us room ka access hai. Jise link milega wo us call me aa sakta hai.
Bahar ke logon ko link dena ho to ek chhota token server (free Cloudflare Worker) lagega, jahan certificate
server par rahe aur app har call par token mange.

## Abhi kya test hua, kya baaki hai

| Cheez | Haal |
|---|---|
| Link banna, copy, WhatsApp share | test hua |
| Link me token banta hai, certificate link me nahi jaata | test hua (Agora ki official library se token verify kiya) |
| App ID ya certificate na ho to saaf message + Settings ka button | test hua |
| App ID galat ho to "App ID galat lag raha hai" | test hua (galat App ID se asli Agora tak) |
| Token purana ho to "Link ka time khatam" | code me hai, asli call par test hoga |
| Room ke states: jud raha / intezaar / jud gaya / reconnect / fail | test hua (SDK stub se) |
| Timer poora hote hi room band, link dead | test hua |
| Offline par app khulta hai (PWA cache) | test hua |
| **Do phone par asli aawaz aur video** | **baaki** — pehla asli test do phone par |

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
assets/admin.js       + token minter (Agora AccessToken2, browser me)
assets/call.js        call room: Agora join with token, tracks, states, timer, expiry
assets/fonts/         Inter
icons/                PWA icons
manifest.webmanifest  PWA
sw.js                 offline cache
```

## Publish (GitHub Pages)

Repo public hona chahiye (free plan). Settings → Pages → Branch: `main`, folder `/ (root)`.
Site: `https://<username>.github.io/panditcall/`

Naya version: files update karo, `sw.js` me `CACHE` ka naam badal do (`panditcall-v1.3`), phir push.

---

PanditCall v1.2 · Made by Vishal
