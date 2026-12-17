# İzmir Ulaşım Haritası

İki İZBAN istasyonu seçerek önceki kalkışı ve sıradaki seferlerin kalkışına kalan süreyi görebilirsiniz. Geri sayım İzmir saatine göre yapılır. Mavi simge sıradaki treni, beyaz simgeler daha sonraki trenleri, soluk simgeler ise kalkış istasyonunu geçmiş trenleri gösterir.

**Tren konumları tahminidir.** Uygulama, önceki istasyonlardan gelen seferlerin varış saatlerini seçilen istasyonun kalkış saatleriyle eşleştirir. Ortak bir tren kimliği olmadığı için aynı saate denk gelen farklı seferler karışabilir. Henüz hareket etmemiş veya eşleştirilememiş trenler listede kalır, haritada gösterilmez. Konum hesabı tarife noktaları arasında sabit hız varsayar. Gecikmeler ve iptaller hesaba katılmaz.

## Yerelde çalıştırma

Proje klasöründe şu komutu çalıştırın.

```sh
python -m http.server 8011 --bind 127.0.0.1
```

[Haritayı tarayıcıda açın](http://127.0.0.1:8011/). Sayfayı doğrudan dosya olarak açmak GeoJSON verilerinin yüklenmesini engelleyebilir. Leaflet ve belediye servisleri için internet bağlantısı gerekir.

Statik sunucuda `index.html`, `style.css`, `izmir-map.js`, `izmir-map.geojson`, `izban-track.geojson`, `izban-banner.png`, `izban-train.svg` ve `favicon.svg` aynı dizinde bulunmalıdır.

## Veri kaynakları

- İzmir Büyükşehir Belediyesi [istasyon listesi](https://openapi.izmir.bel.tr/api/izban/istasyonlar) ve [İZBAN sefer saatleri](https://acikveri.bizizmir.com/tr/dataset/izban-banliyo-hareket-saatleri) servislerini sağlar. [API belgesi](https://openfiles.izmir.bel.tr/471310/docs/izban-WebServisKullanimDokumani_1.0.pdf) ve [Aliağa – Karşıyaka örnek yanıtı](https://openapi.izmir.bel.tr/api/izban/sefersaatleri/1/15) üzerinden veri biçimini inceleyebilirsiniz.
- Ray geometrisi ve yerel harita verileri © [OpenStreetMap katkıda bulunanlar](https://www.openstreetmap.org/copyright), ODbL 1.0. Arka plan [OpenStreetMap Fransa Ege arşivinden](https://download.openstreetmap.fr/extracts/europe/turkey/) türetilmiştir. Haritadaki kaynak atfı görünür tutulmalıdır.
- İzmir çevresindeki kıyılar [Natural Earth 1:10m Land](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/) verisiyle tamamlanmıştır.
