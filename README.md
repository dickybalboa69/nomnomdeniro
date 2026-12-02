# Nomnomdeniro

**Türkçe** · [English](README.en.md)

Diyetisyeninin beslenme planını, antrenman programını, kilonu, suyunu ve uykunu tek yerde
takip etmek için açık kaynaklı, **internetsiz çalışan** bir Android uygulaması.
Hesap yok, sunucu yok, reklam yok: kayıtların yalnızca kendi telefonunda durur.

*An offline, open-source daily tracker for a dietitian's meal plan, a gym program, body
measurements, water and sleep. Turkish and English interface. English README: [README.en.md](README.en.md).*

## Neler var

- **Bugün** — günün öğünleri, su, kahve/çay, sıradaki iş ve haftanın özeti tek ekranda.
- **Beslenme** — planındaki her öğünü tek dokunuşla işaretle (plana uygun / muadil / plan dışı /
  atladım). Geç yenen öğün sonrakileri kaydırır. Hafta içi ve hafta sonu ayrı liste olabilir.
- **Antrenman** — A/B/… günlü program, süperset, set ve dinlenme sayacı, son antrenmandaki
  ağırlıklar ve "her set üst tekrara ulaştıysa bir adım artır" önerisi. İstersen sonda eğimli
  yürüyüş (koşu bandı) kaydı.
- **İlerleme** — kilo ve vücut analizi ölçümleri, haftalık eğilim, hedefe kalan hız, güç grafikleri.
- **İsteğe bağlı alanlar** — uyku, mesai (giriş-çıkış ve saat dengesi), iş görevleri, sosyal,
  takvim. Kullanmadığını Ayarlar'dan kapatırsın.
- **Hatırlatıcılar** — öğünden 30 dk önce ve su gerisinde kalınca telefon bildirimi (internet gerekmez).
- **Yedek** — her değişiklikten sonra otomatik yedek dosyası; istediğin zaman paylaş ya da geri yükle.
- **Türkçe ve İngilizce** — telefonun diline göre otomatik seçilir; Ayarlar → *Dil · Language*'dan
  değiştirebilirsin. Tarih, sayı (75,5 / 75.5) ve örnek veriler de seçilen dile göre gelir.

> Uygulama **porsiyon ya da kalori hesaplamaz** ve plan önermez. Yalnızca senin girdiğin planı
> gösterir ve ne olduğunu kaydeder. Beslenme ve sağlıkla ilgili kararları diyetisyeninle ya da
> doktorunla ver. Antrenmanda ağrı olursa dur ve bir uzmana danış.

## Kurulum (telefon)

1. Bu sayfadaki **Releases** bölümünden en son `Nomnomdeniro-….apk` dosyasını telefonuna indir.
2. Dosyayı aç. Android "bilinmeyen kaynaklardan yükleme" izni isterse, tarayıcına ya da dosya
   yöneticine bu izni ver.
3. İlk açılışta adını yaz (isteğe bağlı) ve **Örnek verilerle başla** ya da **Boş başla**'yı seç.

Release henüz yoksa ya da kendi kopyanı derlemek istiyorsan aşağıdaki "Kendi APK'nı derle"
bölümüne bak.

## Kendi bilgilerinle kullan

Örnek plan ve program yalnızca uygulamayı denemek için. Kendi bilgilerini girmenin üç yolu var:

- **Uygulamanın içinden:** Beslenme → *Planı düzenle* (öğün adı, saat, seçenekler ve her
  seçeneğin satırları), Antrenman → *Programı düzenle*, İlerleme → *Ölçüm ekle*,
  Ayarlar → ad, kilo hedefi, su hedefi, yatış saati.
- **Güncelleme paketiyle:** Ayarlar → *Güncelleme ve yedek* → *Dosya seç* ya da *Kod yapıştır*.
  Paket, uygulamanın kayıtlarını doğrudan yazan küçük bir JSON dosyasıdır (biçim aşağıda).
- **Yapay zekâ asistanıyla:** Diyetisyeninin listesinin fotoğrafını ya da PDF'ini bir sohbet
  asistanına ver, bu README'deki biçimi göster ve "bunu Nomnomdeniro güncelleme paketine çevir"
  de. Çıkan JSON'u *Kod yapıştır*'a yapıştır. Uygulama yüklemeden önce içeriği özetler; yanlış
  görünüyorsa uygulama.

### Güncelleme paketi biçimi

```json
{
  "nnd": "update",
  "v": 1,
  "note": "Ocak listesi ve ölçümü",
  "docs": {
    "plans/2027-01-04": {
      "validFrom": "2027-01-04",
      "title": "Ocak planı",
      "by": "Diyetisyenim",
      "listNote": "Ara öğünler yer değiştirebilir.",
      "weekday": [
        { "id": "kahvalti", "name": "Kahvaltı", "time": "08:30",
          "options": [ { "label": "Yumurtalı", "lines": ["2 yumurta", "1 dilim peynir", "Söğüş"] },
                       { "label": "Yulaflı",   "lines": ["Yulaf", "Süt", "Meyve"] } ] },
        { "id": "ogle", "name": "Öğle yemeği", "time": "13:00",
          "options": [ { "label": "Plan", "lines": ["Izgara tavuk", "Salata"] } ] }
      ],
      "weekend": [ … aynı biçim … ]
    },
    "measurements/2027-01-04": {
      "date": "2027-01-04", "weight": 80.4, "fatPct": 28.1, "fatKg": 22.6,
      "muscleKg": 54.3, "water": 41.2, "waist": 92, "source": "diyetisyen"
    }
  },
  "remove": []
}
```

- Yol biçimi `koleksiyon/kimlik`. Kimlik harf, rakam, `.`, `_` ve `-` içerebilir.
- **Plan:** `plans/<başlangıç tarihi>`. Her gün için geçerli plan, başlangıç tarihi o günden
  önceki en yeni plandır; eski günler eski planla kalır. Hafta sonu ayrı değilse `weekend`
  listesine `weekday`'in aynısını koy. Öğün `id`'lerini sabit tut ki işaretlerin kaybolmasın.
- **Ölçüm:** `measurements/<tarih>`; `weight` zorunlu, diğerleri isteğe bağlı.
- **Antrenman programı:** `programs/<kimlik>` (alanlar `src/domain/training.js` başında).
  En kolayı programı uygulamada kurmak.
- `remove` ile bir kaydı silebilirsin: `"remove": ["plans/2026-12-01"]`.
- Komut satırından paket yapmak için: `node tools/make-update.mjs --note "…" plans/2027-01-04=plan.json > paket.json`

Tüm kayıt biçimleri `src/domain/*.js` dosyalarının başındaki notlarda.

## Kendi APK'nı derle

### GitHub Actions ile (bilgisayar gerekmez)

1. Bu repoyu **fork**'la.
2. Fork'unda **Actions** sekmesini aç ve iş akışlarını etkinleştir.
3. Her push'ta `android` iş akışı testleri çalıştırır, uygulamayı derler ve APK'yı
   **Artifacts** altına koyar. **Releases → Draft a new release**'ten `v1.0.1` gibi yeni bir
   etiketle sürüm yayımladığında (ya da böyle bir etiketi push'ladığında) APK o sürüme eklenir.

**İmzalama anahtarı (önemli).** Android bir güncellemeyi yalnızca önceki sürümle **aynı
anahtarla** imzalanmışsa kurar. Anahtar eklemezsen iş akışı bir *debug* APK üretir; kurulur
ama her derleme farklı geçici anahtarla imzalandığı için sonraki sürüm üzerine kurulmaz
(kaldırıp kurman gerekir; önce yedek al). Kalıcı bir anahtar için:

```bash
keytool -genkeypair -v -keystore nomnomdeniro.jks -alias nnd -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 nomnomdeniro.jks   # macOS: base64 -i nomnomdeniro.jks
```

Sonra fork'unda **Settings → Secrets and variables → Actions** altına şu dört gizli değeri ekle:

| Secret | Değer |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | `base64` komutunun çıktısı |
| `ANDROID_KEYSTORE_PASSWORD` | anahtar deposu şifresi |
| `ANDROID_KEY_ALIAS` | `nnd` (ya da seçtiğin takma ad) |
| `ANDROID_KEY_PASSWORD` | anahtar şifresi |

`.jks` dosyasını ve şifreleri **asla repoya koyma**, güvenli bir yerde sakla. Anahtarı
kaybedersen sonraki sürümler mevcut kurulumun üzerine kurulamaz.

### Kendi bilgisayarında

Node.js 22, JDK 21 ve Android SDK gerekir.

```bash
npm ci
npm test
npm run sync                       # web uygulamasını derler ve android/ klasörüne kopyalar
cd android && ./gradlew assembleDebug
# APK: android/app/build/outputs/apk/debug/app-debug.apk
```

İmzalı sürüm için `android/` ile aynı düzeyde `keystore/keystore.properties` oluştur
(`storeFile`, `storePassword`, `keyAlias`, `keyPassword`; `keystore/` git'e girmez) ya da
`NND_KEYSTORE_FILE`, `NND_KEYSTORE_PASSWORD`, `NND_KEY_ALIAS`, `NND_KEY_PASSWORD` ortam
değişkenlerini ayarla, sonra `./gradlew assembleRelease`.

Arayüzü tarayıcıda denemek için: `npm run build:android && npx http-server www` (ya da
`python3 -m http.server -d www`). Kayıtlar tarayıcının IndexedDB'sinde tutulur.

## İki hedef, tek kod

| Hedef | Derleme | Kayıtlar | Ekstra |
| --- | --- | --- | --- |
| **Android uygulaması** (ana) | `npm run build:android` → `www/` → Capacitor → APK | telefonda (IndexedDB + otomatik yedek dosyası) | telefon bildirimleri, internetsiz |
| claude.ai artifact'i | `npm run build:artifact` → `dist/index.html` | artifact'in veritabanı | Claude asistanı, Google Takvim |

Artifact hedefi, sayfayı claude.ai'da kendi artifact'in olarak yayımlamak isteyenler için.
Android hedefi `src/platform/android.js` içinde aynı veritabanı arayüzünü yerel olarak sağlar,
böylece ekran ve kural kodu iki hedefte de aynıdır.

## Kod düzeni

```
src/core/       zaman, html şablonları + morph, durum, veritabanı bağlantısı, çizim döngüsü/yönlendirici
src/core/i18n.js  arayüz dili: $t(), dil seçimi · src/i18n/en.js İngilizce çeviriler
src/domain/     DOM'suz kurallar: nutrition, training, life, calendar, assistant, system, transfer, examples
src/ui/         ikonlar, ortak bileşenler, grafikler, kadran, alt sayfa, bildirim
src/screens/    today, nutrition, plan (plan düzenleyici), training, progress, life, assistant, more
src/styles/     tasarım değişkenleri, temel, bileşenler, ekranlar
src/platform/   hedef bayrağı, Android katmanı (yerel veritabanı, bildirimler, geri tuşu, yedekler)
android/        Capacitor Android projesi (ikonlar tools/icons.py ile)
test/           node:test birim testleri (npm test)
```

Görünümler `(route) → html` döndüren saf fonksiyonlar. `invalidate()` her karede bir çizim
planlar; `morph()` canlı DOM'u yeni işaretlemeye doğru yamar (`data-key`/`id` ile), böylece
odak, kaydırma ve CSS geçişleri korunur. `[data-a]` tıklamaları kayıtlı eylemleri,
`[data-in]`/`[data-ch]` girdi işleyicilerini çağırır. Çerçeve yok.

## Katkı

Hata bildirimi ve önerilere açık: bir **Issue** aç ya da **Pull Request** gönder.

- Değişiklikten önce ve sonra `npm test` çalıştır; yeni kurallar için `test/` altına test ekle.
- Sağlık kuralları korunur: uygulama porsiyon ya da kalori değiştirmez, plan önermez;
  ağırlık artışı her seferinde bir adımdır ve 10 kg üzeri bir adım yazım hatası sayılıp
  kendiliğinden uygulanmaz.
- Arayüz metinleri kodda Türkçe yazılır ve `$t("…")` ile sarılır; İngilizcesi `src/i18n/en.js`'te.
  Yeni bir metin eklediğinde İngilizcesini de ekle (`npm test` eksik çeviriyi yakalar). Yeni bir dil
  eklemek için `src/i18n/en.js`'i örnek alıp `src/core/i18n.js`'e kaydet.
- Kişisel verini (yedek dosyaları, ölçümler, ekran görüntüsündeki kayıtlar) Issue'lara ekleme.

## Lisans

[MIT](LICENSE)
