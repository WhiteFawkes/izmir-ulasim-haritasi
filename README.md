# İzmir Ulaşım Haritası — İZBAN başlangıç planı

## Ürün hedefi

İzmir’deki toplu taşıma araçlarını web haritasında göstermek. İlk aşama İZBAN: yolcu bir başlangıç ve varış istasyonu seçebilmeli, tarifeli seferleri ve trenlerin harita üzerindeki konumunu takip edebilmeli.

## Veri doğruluğu kuralı

- **Canlı GPS:** yalnızca İZBAN veya yetkili bir kurumdan alınan zaman damgalı araç konumlarıyla “canlı” diye gösterilir.
- **Tarifeye dayalı tahmin:** planlı kalkış/varış saatleri ve hat geometrisinden hesaplanır; arıza, gecikme veya iptali bilmez. Haritada ve detay kartında “Tarifeye göre tahmin” etiketi görünür.
- Gerçek zamanlı veri erişilemiyorsa tahmin modu açıkça belirtilir; tahmin ile GPS birbirine karıştırılmaz.

## Doğrulanmış veri kaynakları

- İstasyonlar: `GET https://openapi.izmir.bel.tr/api/izban/istasyonlar` — anonim erişimli JSON; API yanıtı doğrulandı.
- Sefer saatleri: `GET https://openapi.izmir.bel.tr/api/izban/sefersaatleri/{kalkisIstasyonId}/{varisIstasyonId}` — anonim erişimli JSON; örnek Aliağa → Karşıyaka yanıtı doğrulandı.
- İZBAN açık veri kaydı sefer saatleri servisini “sürekli” güncellenen olarak listeliyor: https://acikveri.bizizmir.com/tr/dataset/izban-banliyo-hareket-saatleri
- API şeması, sefer yanıtında sadece kalkış/varış istasyon adı ve ID’si ile hareket/varış saati tanımlıyor: https://openfiles.izmir.bel.tr/471310/docs/izban-WebServisKullanimDokumani_1.0.pdf
- Ray geometrisi: `izban-track.geojson`, OpenStreetMap `railway=rail` çizgilerinden her komşu istasyon çifti için çıkarıldı. GeoJSON, OSM verisi olduğunu ve ODbL lisansını metaverisinde içeriyor; harita üzerindeki atıf görünür tutulmalı.

GTFS kaydı mevcut olmakla birlikte veri eski (portal kaydında son güncelleme 2022) göründüğünden ilk prototipte saatler için GTFS yerine sürekli güncellenen sefer servisi kullanılıyor. İstasyon ve sefer API’lerinin gerçek tarayıcı kullanımı, kota ve hizmet sürekliliği dağıtımdan önce ayrıca izlenmeli.

## İlk çalışan prototip

`index.html` tek sayfalı, mobil uyumlu bir web prototipidir. İstasyonları ve seçilen istasyon çifti arasındaki tarifeli seferleri resmî OpenAPI’den yükler. Hat çizgisi artık istasyonlar arasında düz bağlar çizmek yerine OpenStreetMap’teki demiryolu geometrisini izler. Seçilen güzergâhta tarifeye göre hâlen yolda olması gereken tüm seferler hesaplanır; en yakın varışlı tren büyük, arkadan gelenler daha küçük simgelerle aynı ray geometrisinde gösterilir. Bu tahminler GPS izi değildir.

Yerelde açmak için proje klasöründe `python -m http.server 8011 --bind 127.0.0.1` çalıştırıp `http://127.0.0.1:8011/` adresine gidin. Sayfayı doğrudan `file://` ile açmak GeoJSON dosyalarının yüklenmesini engelleyebilir. Statik sunucuda `index.html`, `style.css`, `favicon.svg`, `izban-banner.png`, `izban-train.png`, `izban-track.geojson`, `izmir-map.js` ve `izmir-map.geojson` aynı dizinde bulunmalıdır.

İzmir arka planı `izmir-map.geojson` dosyasından bir kez okunur. Yakınlaştırma sırasında Leaflet, kıyı çizgisini, parkları ve seçili yolları tarayıcıda yeniden çizer. Bu sadeleştirilmiş veri [OpenStreetMap Fransa Ege arşivinden](https://download.openstreetmap.fr/extracts/europe/turkey/) türetilmiştir. © [OpenStreetMap katkıda bulunanlar](https://www.openstreetmap.org/copyright), ODbL 1.0. Simge yerlerin çizimleri ve görünürlük eşikleri `izmir-map.js` içindedir.

İzmir kıyısının dışındaki genel görünüm için [Natural Earth 1:10m Land](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/) verisi kullanılır. Kıyılar tek bir geometri olarak yerel dosyada saklanır.

## Gerçek zamanlı veri gereksinimi

İZBAN’dan yazılı olarak, kamuya açık/kurumsal kullanım için aşağıdaki seçeneklerden biri talep edilmeli:

1. GTFS-Realtime Vehicle Positions, Trip Updates ve Service Alerts; veya
2. Belgelenmiş, kararlı bir HTTPS JSON API (araç/sefer kimliği, enlem-boylam, yön, ölçüm zamanı, gecikme/iptal bilgisi); veya
3. Bu verileri sunan yetkili bir kurum entegrasyon kanalı.

Yanıtla birlikte erişim şartları, lisans/atıf metni, kota, yenileme sıklığı, geçmiş/veri saklama koşulları, bakım/iletişim noktası, test ortamı ve CORS/server-to-server koşulları netleştirilmeli. Kullanıcı uygulamasında her veri yanıtının ölçüm zamanı ve kaynağı gösterilmeli; eski veri “canlı” olarak sunulmamalı.

## Önerilen ilk teknik dilimler

1. İstasyon verisini doğrula; koordinatları, adları, hat geometrisini ve lisansı kayda al.
2. Güncel GTFS’yi temin edip durak, sefer ve şekil dosyalarını ayrıştır.
3. Haritada İZBAN hattı ve istasyonları; istasyon seçimi, yön/varış seçimi ve sefer listesi.
4. Sefer boyunca tarife tabanlı tahmini göster; görünür tahmin etiketi, planlanan duraklar ve son hesaplama zamanı.
5. Resmî canlı besleme sağlanırsa aynı arayüze veri kaynağına göre “Canlı konum” durumu ekle.

## Açık işler

- [ ] İZBAN’dan gerçek zamanlı tren pozisyonu/GTFS-RT erişimi ve şematik olmayan hat geometrisi talep et.
- [ ] Servis kullanım koşulu, kota, süreklilik ve yeniden kullanım/lisans şartlarını İZBAN’dan teyit et.
- [ ] Tarifeye göre tahmin çizgisini lisanslı/doğrulanmış demiryolu hat geometrisiyle değiştir.
- [ ] Tahmin seferini ara istasyon saatleriyle eşleştirip konum hesabının doğruluğunu artır.
