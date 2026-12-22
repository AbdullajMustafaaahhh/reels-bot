# Reels Bot – Asaan Guide (Roman Urdu)

## Yeh bot kya karta hai
Har roz subah taqreeban **5:15 baje (Pakistan time)** GitHub khud 4 reels banata hai. Aap ka PC aur phone band ho to bhi:

1. **Ayat of the Day** (wohi ayat jo app us din dikhati hai)
2. **Hadees of the Day** (wohi hadees jo app dikhati hai)
3. **Tasbeeh of the Day** (poori counter wali reel; sab tasbeeh baari baari, koi repeat nahi jab tak sab na ho jayein)
4. **Allah ke 3 naam** (roz 3 naam, 33 din mein 99 poore)

Har reel ke upar heading hoti hai ("Ayat of the Day", "Hadees of the Day", "Tasbeeh of the Day", "Allah ke 3 Naam" + "اللہ تعالیٰ کے یہ 3 نام 100 بار پڑھیں").

Reels ki lambai:
- Ayat, Hadees aur Asma: 30 second.
- 100 se kam ginti wali tasbeeh: 30 second.
- 100 wali tasbeeh: ~1.5 se 2 minute.
- 1000 wali tasbeeh: reel mein sirf 100 tak ginti hoti hai (app mein 1000 hi rehti hai).
- Har tasbeeh reel shuru mein poora text (Arabic, Urdu, English) dikhati hai. Bahut lamba text (jaise Ayat ul Kursi) 25 second tak dikhta hai, phir counter mein sirf shuru ke alfaaz + "…" aate hain.

Har din ki 4 reels ke 4 alag themes hote hain. Koi theme tab tak dobara nahi aata jab tak 38 ke 38 use na ho jayein.

## Roz ka kaam (2-3 minute)
1. Phone par yeh link kholein (bookmark bana lein): **https://abdullajmustafaaahhh.github.io/reels-bot/**
2. Har reel ke neeche **⬇ Video download** dabayein.
   - **Android:** video "Downloads" mein aur gallery mein aa jati hai.
   - **iPhone:** download Files app mein jata hai. Files > Downloads mein video kholein, Share dabayein, phir **Save Video**.
3. **📋 Caption copy** dabayein.
4. Instagram mein **+** > **Reel** chunein, video lein, caption ki jagah paste karein, aur **Share** kar dein.
5. Upload ke suggested time page par likhe hain: 12:30, 13:30, 15:30, 16:30.

Page ka upar wala date dekh lein. Woh aaj ka hona chahiye. Agar kal ka date dikhe to page refresh karein (neeche khainchein).

## Agar GitHub email aaye ("Run failed")
- Iska matlab hai koi reel automatic check mein fail hui (masalan text panel mein fit nahi hua), ya koi aur masla aaya.
- Jo reels theek thi woh page par phir bhi hongi. Fail wali reel page par laal dabbe mein dikhegi, saath uski wajah likhi hogi.
- Mujhe (Claude ko) us email ka screenshot bhej dein.

## Bot ko rokna / dobara chalana
- **Rokna:** github.com/abdullajmustafaaahhh/reels-bot > **Actions** > left mein **Daily reels** > daayein **⋯** > **Disable workflow**.
- **Dobara shuru:** wahin jaa kar **Enable workflow** dabayein.
- **Abhi isi waqt bana lo:** Actions > Daily reels > **Run workflow** > hare button **Run workflow** par click karein. Is se aaj ki reels dobara banti hain, wohi items aur themes ke saath; deck aage nahi barhta.

## Kal ki / pichli reels kya thi
Repo mein `log/` folder dekhein. Har din ki ek file hai (masalan `log/2026-12-21.json`). Us mein themes, items aur har reel ke ok hone ka record hai. Poori yaad-dasht `state.json` mein hai; is file ko haath na lagayein.

## Nayi ayaat / ahadees / tasbeeh
- App mein (`ayah-of-day.json`, `hadith.json`) nayi ayaat ya ahadees daalein to bot agle din khud unhein le lega. Bot hamesha wohi chunta hai jo app us din dikhati hai.
- Admin panel se nayi tasbeeh daalein to woh khud tasbeeh deck mein shamil ho jati hai.

## Naye themes
App ki `th-registry.js` mein naya theme add karein. Bot agle din use khud deck mein shamil kar lega, kuch aur nahi karna. 38 themes ÷ 4 roz = har theme taqreeban 9-10 din baad wapas aata hai; zyada themes hon to aur der baad.

## Mazeed note
- GitHub 60 din tak repo mein koi activity na ho to scheduled kaam band kar deta hai. Bot roz `state.json` save karta hai, is liye yeh khud active rehta hai.
- Repo mein koi password ya secret nahi hai, aur is tareeqe mein kisi secret ki zaroorat bhi nahi.
- Agar baad mein aap naya Facebook account bana lein to Instagram par khud post karne wala hissa bhi lagaya ja sakta hai.


## Tasbeeh video (updated 22 Dec 2026)
- Heading on top: only "Tasbeeh of the Day". Then the app's own animated theme (Arabic, counter, beads) - no intro card.
- Every tasbeeh video counts to 100 (about 1.5-2 min). Only Ayat ul Kursi keeps its own count + a title card.
