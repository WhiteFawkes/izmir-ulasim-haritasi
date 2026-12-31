# İzmir Ulaşım Haritası

**[Source-Available / Restricted Use — Lisans taslağı](LICENSE)**

> **Belediyeler, kamu kurumları ve ticari kuruluşlar, önceden yazılı izin almadan projeyi kendi sistemlerinde, ürünlerinde veya hizmetlerinde kullanamaz.**
> [İzin talep et](mailto:buraksuzmetas@hotmail.com) · [Kullanım koşulları](#license--lisans-ve-kullanım-koşulları)

İZBAN, Metro M1, İZDENİZ, Tramvay veya ESHOT için iki istasyon ya da iskele seçerek önceki kalkışı ve sıradaki seferlerin kalkışına kalan süreyi görebilirsiniz. Geri sayım İzmir saatine göre yapılır. İZBAN’da mavi, Metro’da kırmızı simge sıradaki treni, beyaz simgeler daha sonraki trenleri, soluk simgeler ise kalkış istasyonunu geçmiş trenleri gösterir.

**Tren konumları tahminidir.** İZBAN için uygulama, önceki istasyonlardan gelen seferlerin varış saatlerini seçilen istasyonun kalkış saatleriyle eşleştirir. Ortak bir tren kimliği olmadığı için aynı saate denk gelen farklı seferler karışabilir. Henüz hareket etmemiş veya eşleştirilememiş trenler listede kalır, haritada gösterilmez. Konum hesabı tarife noktaları arasında sabit hız varsayar. Gecikmeler ve iptaller hesaba katılmaz.

## Ana ekrana ekleme ve çevrimdışı kullanım

[İzmir Ulaşım Haritası’nı açın](https://whitefawkes.github.io/izmir-ulasim-haritasi/). Telefonda **Seferler** panelini genişletin. Panelin sonundaki **Ana ekrana ekle** düğmesi kurulum seçeneklerini ve çevrimdışı hazırlık durumunu gösterir. Kurduktan sonra uygulamayı ilk kez internet bağlantısıyla açın.

- iPhone’da Safari’nin **Paylaş → Ana Ekrana Ekle** seçeneğini kullanın. Görünüyorsa **Web Uygulaması Olarak Aç** seçeneğini etkinleştirin. [Apple Destek](https://support.apple.com/tr-tr/guide/iphone/iphea86e5236/ios)
- Android’de uygulama içindeki yükleme düğmesini veya Chrome menüsündeki yükleme seçeneğini kullanın. [Chrome Yardım](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=tr)

| İçerik | Bağlantı kesildiğinde |
| --- | --- |
| Temel harita, raylı hatlar ve iskeleler | İlk başarılı hazırlıktan sonra harita açılır. |
| Metro, Tramvay ve ESHOT | Yerel takvim geçerliyse sefer saatleri gösterilir. Hat çizimi kayıtlı olmayan otobüslerde duraklar ve saatler kullanılabilir. |
| İZBAN ve İZDENİZ | Yalnızca İzmir saatiyle aynı gün alınmış tarife kayıtları okunur. Sonradan duyurulan değişiklikler ve iptaller görünmeyebilir. |
| Sokak ayrıntıları, otobüs çizimleri ve yürüyüş yolları | Önceden yüklenmiş parçalarla sınırlıdır. Eksik yaya ağı yolculuk planlamasını engelleyebilir. |
| Canlı otobüsler ve durağa yaklaşan araçlar | İnternet gerekir. Bu veriler çevrimdışı kullanım için kaydedilmez. |

Tarife önbelleği en fazla 80 yanıt tutar. Önceki günün kayıtları yeni bir tarife yazıldığında temizlenir. Hat, sokak ve yürüyüş önbellekleri sırasıyla 40, 64 ve 16 dosyayla sınırlıdır. Tarayıcı depolama alanı gerektiğinde kayıtları silebilir. Bir güzergâhı favorilere eklemek tarifenin kalıcı olarak tutulacağını garanti etmez.

## Birleşik yolculuk planlayıcı

Otobüs duraklarını ararken aynı adlı peronları hat, yön ve fiziksel durak koduyla ayırt edebilirsiniz. Örneğin `446 İlkevler` araması Bostanlı İskele yönünde 21056, İzkent Son Durak yönünde 21055 kodunu gösterir. Karşı uçta bir otobüs durağı seçilmişse o durağa uygun yöndeki eşleşmeler öne çıkar. Tam durak kodu konum izni olmadan da çalışır.

Tarayıcı konum iznini önceden vermişseniz ve ölçüm doğruluğu 50 m veya daha iyiyse arama sonuçlarında yaklaşık kuş uçuşu mesafesi görünür. Arama ekranının açılması yeni izin istemez. Konum desteği olmayan tarayıcılarda ad, yön ve kod kullanılabilir.

İZBAN veya İZDENİZ yanıtları beklenirken hazır olan yerel seçenekler gösterilir. Seçtiğiniz yolculuk yeni seçenekler geldiğinde açık kalır. Sıralama tercihini değiştirirseniz yeni sıralamanın ilk sonucu açılır.

Haritadaki **Nereye?** düğmesine dokunun. Durak adı, ESHOT durak kodu, iskele veya Saat Kulesi gibi bir yer arayın. Başlangıç **Konumum** olarak gelir. Konum izni vermeden planlamak için önce **Nereden** alanından bir durak seçin. Her iki alan için de **Haritadan seç** kullanılabilir.

### Yolculuk zamanı

**Nereye? → Şimdi** düğmesinden zamanı seçip **Uygula**'ya dokunun. Tarih ve saatler cihazın saat diliminden bağımsız olarak İzmir'e göre yorumlanır.

| Seçim | Arama kapsamı |
| --- | --- |
| Şimdi | Hemen yola çıktığınızda yetişebileceğiniz ilk 90 dakika içindeki kalkışlar. |
| Şu saatte çık | Seçilen tarih ve saatte başlangıç noktasından yola çıkarsınız. İlk biniş için o andan itibaren 90 dakika taranır. |
| Şu saatte var | Son yürüyüş dahil hedefe en geç belirtilen saatte ulaşmak için gereken en geç çıkış hesaplanır. Hedef saatten geriye doğru en çok 24 saat aranır. Geçmişte kalan çıkışlar elenir. |
| Son sefer | İlk aracın seçilen hizmet gününe ait seferleri arasında her güzergâh için bulunan en geç çıkış gösterilir. Tarifenin 24.10 kaydı ertesi gün 00.10 olarak, takvim tarihiyle görünür. Yeni hizmet gününün sabah seferleri bu listeye karışmaz. |

**Çıkış**, başlangıç noktasından yola çıkacağınız saattir. Aracın kalkışı, yürüyüş ve biniş payından sonra gelir. Varış veya son sefer aramasında varsa **Bir önceki seçenek** satırını açarak aynı güzergâhta daha erken bir bağlantıyı inceleyebilirsiniz. Sınırlı sayıda güzergâh karşılaştırıldığı için sonuçlar tüm ağın kesin son seferini garanti etmez.

Metro, Tramvay ve ESHOT için yerel hizmet takvimi ve yayımlanmış istisnalar kullanılır. İZBAN servisi tarih, İZDENİZ servisi ise haftanın günü dışında kesin bir tarih sunmadığı için ileri tarihli aramalara bu iki tür dahil edilmez. Planlayıcıda **Şimdi** ve **Şu saatte çık** aynı tarih kuralını kullanır. İZBAN kalkışları haritada, Yakınımda’da ve favorilerde de ertesi güne kopyalanmaz. Bugün 23.56’da kalkan bir trenin yarın 00.21’de varması mümkündür. İZDENİZ'de iskelenin listesinde eşleşen, varış saati geçerli ve iptal edilmediği hat tarifesinde belirtilen seferler kullanılır. Özel gün değişiklikleri verilere yansımamış olabilir.

**En hızlı** (varış ve son sefer için **En geç çıkış**), **Az yürüyüş** ve **Az aktarma** seçenekleri bulunan yolculukları sıralar. Bir sonuca dokununca hatlar kendi renkleriyle, yürüyüş yolları kesikli çizgilerle görünür. Yürüyüş adımına dokunarak yolu yakından inceleyin. Yolculuk başlığı tüm rotayı yeniden gösterir. **Yenile** seçilen zaman ölçütünü korur.

- Toplam süre, yola çıkıştan tahmini varışa kadar yürüyüşleri, beklemeyi ve araçta geçen süreyi içerir. Hesap tarife temellidir. İZDENİZ’de bildirilen iptaller elenir. Araçların gerçek gecikmeleri ve istasyon içindeki geçiş süreleri bilinmez.
- Önce beş ulaşım türünde doğrudan ve tek aktarmalı seçenekler aranır. Başlangıç ve varış için 1 km çevredeki duraklar ve en fazla 20 dakikalık yaya yolları değerlendirilir. Her aktarmada 450 m çevrede en fazla 12 dakikalık yürüyüş aranır.
- **Nereye?** ve **Yakınımda** aynı biniş hesabını kullanır. Yürüyüşe yol bağlantı mesafeleri, cihazın bildirdiği konum doğruluğu ve araca göre 1–5 dakikalık biniş payı eklenir. Haritadan seçilen noktaya veya aktarmaya GPS payı eklenmez. Aktarma yürüyüşü bittikten sonra bekleme en fazla 90 dakikadır. İlk araçla bağlantı kurulamıyorsa daha geç kalkışlar da değerlendirilir.
- Yürüyüşler cihazdaki yol ağıyla hesaplanır. Durakların yola bağlantısında 25 m sınırı kullanılır. Bazı simgeler için yakındaki yol noktası esas alınır ve mesafe açıklanır. İşaretlenmemiş geçişler, merdivenler ve erişim kısıtları olabilir.
- Performans için aday sayısı sınırlandırılır. Her sıralamada en fazla beş farklı hat birleşimi gösterilir. En hızlı sonuç yalnızca karşılaştırılan seçenekler içindir. Bir sonucun bulunamaması o yönde hiç sefer olmadığı anlamına gelmez.
- Konum ve arama metni cihazda işlenir. İZBAN ve İZDENİZ saatleri için belediye servislerine istasyon veya iskele kodlarıyla istek yapılır. İlk grupta en fazla 12 farklı yolculuk ayağı sorgulanır. Kalan seçenekler varsa **Daha fazla ara** aynı çıkış saatiyle sıradaki grubu kontrol eder ve önceki sonuçları korur. Beş dakika sonra veya gün değiştiğinde **Yenile** ile yeni arama yapın. Alınamayan tarifeler ayrıca belirtilir.

### İki aktarmalı yolculuklar

**Şimdi** ve **Şu saatte çık** aramalarında önceki tarama sonuç vermezse planlayıcı otomatik olarak **ESHOT, Metro ve Tramvay** tarifelerinde iki aktarmaya kadar arar. **Daha fazla ara** görünüyorsa önce kalan tarifeleri kontrol edin. Bir yerel takvim eksikse planlayıcı bunu belirtir ve kalan geçerli tarifelerle devam eder. Önceki hizmet gününden gece yarısına sarkan kayıtlar korunur. İZBAN ve İZDENİZ bu ek taramada yer almaz. **Şu saatte var** ve **Son sefer** aramaları en fazla bir aktarmayla sınırlıdır.

Örneğin 9 Ocak 2027 saat 17.45 için 12724 kodlu Peker Mahallesi Eski Son Durak’tan 32265 kodlu Ulucak Ardıç’a giderken 157 ile Bahribaba’ya, Konak’tan Metro ile Evka 3’e ve 966 ile Ulucak’a ulaşabilirsiniz. Bu tarife örneğinde aktarma yürüyüşleri sırasıyla 240 m ve 68 m’dir. Harita ve yolculuk rehberi ikisini ayrı gösterir.

Ek arama önce en az aktarmalı seçeneği, aynı aktarma sayısında en erken varışı, eşitlikte en az yürüyüşü seçer. Tek bir öneri gösterir. Biniş payları, her aktarmadaki 90 dakikalık bekleme sınırı ve merdiven tercihi korunur. İlk kullanımda yaklaşık 500 KiB tutan aktarma dizini indirilir. Çevrimdışı kullanım için bu dizinin ve ilgili yaya ağı parçalarının önceden yüklenmiş olması gerekir.

### Merdivenden kaçın

**Nereye?** ekranında saat seçiminin yanından veya **Yakınımda → Yürüyüş** listesinden **Merdivenden kaçın** seçeneğini açın. İki ekran aynı tercihi paylaşır. Sayfayı yeniden yüklediğinizde tercih sıfırlanır.

İlk yürüyüş, aktarma ve son yürüyüş için arama merdiven olarak işaretli yolları dışarıda bırakarak yeniden yapılır. Daha uzun bir yol bulunabilir veya bazı seçenekler elenebilir. En yakın yol parçası bir merdivense konum başka bir sokağa kaydırılmaz. Yakınımda ekranında yaya bağlantısı bulunamayan durakların kuş uçuşu mesafesi gösterilir.

**Basamaksız erişim garanti edilmez.** Yaya ağı eksik olabilir. Kaldırımlar, rampaların eğimi, asansörlerin çalışması, istasyon içi geçişler ve araca biniş koşulları doğrulanmaz.

### Yolculuk rehberi

Bir planı açıp **Yolculuğu başlat** düğmesine dokunun. Kart ve harita sıradaki yürüyüşü, binişi veya inişi gösterir. Otobüslerde fiziksel durak kodu da görünür. **Bindim** ve **İndim** ile ilerleyin. **Önceki adım** son onayı geri alır. Kalkış saati geçtiğinde kartta uyarı görünür. Tarife saati tek başına adımı değiştirmez.

**Yeniden planla** varışı ve merdiven tercihini korur. Çıkış zamanı **Şimdi** olur. Yeni başlangıcı durak arayarak, haritadan veya **Konumum** ile seçebilirsiniz. Durak ya da harita noktasıyla başlayan ve biten bir yolculuk için konum izni gerekmez. Rehber konumunuzu takip etmez, arka planda bildirim göndermez ve sayfa yenilendiğinde kapanır.

## Favorilerim

İZBAN, Metro, İZDENİZ, Tramvay veya ESHOT’ta güzergâhı seçin. Ulaşım sekmelerinin yanındaki **yıldız → Favorilere ekle** ile kaydedin. Dönüş yönünü ayrıca kaydedebilirsiniz. Dolu yıldız seçili güzergâhın kayıtlı olduğunu gösterir.

Listeyi açtığınızda her güzergâh için biniş durağından sıradaki tahmini kalkış görünür. Bir saatten kısa süreler dakika olarak, daha uzak kalkışlar saat olarak gösterilir. Bir kayda dokunmak hattı ve iki durağı yeniden seçer. **Düzenle** ile özel ad verebilir veya **Kaldır** ile silebilirsiniz. **Bitti** değişiklikleri kaydeder.

Favoriler ve özel adlar yalnızca bu tarayıcının yerel depolamasında tutulur. Site verilerini temizlemek kayıtları siler. Depolama kapalıysa değişiklikler yalnızca sayfa açıkken korunur. Favoriler konum izni istemez. Liste açıkken tarifeleri almak için ilgili hat, istasyon veya iskele bilgileriyle istek yapılabilir. Özel adlar bu isteklere eklenmez.

## Metro M1

Halkapınar ve Hilal aktarma istasyonları iki renkli halkayla işaretlenir. Sefer listesi yalnızca iki istasyonda doğru sırayla duran trenleri içerir. Fahrettin Altay’da sonlanan seferler Narlıdere uzatmasına giden yolculara gösterilmez.

[İzmir Metro GTFS](https://www.izmirmetro.com.tr/gtfs/rail-metro-gtfs.zip) verisi her seferin ara istasyon saatlerini içerir. Haritada trenin iki istasyon arasında sabit hızla ilerlediği varsayılır. Sefer günü İzmir saatine göre belirlenir. Gece yarısından sonraki hareketler için önceki günün tarifesi de kontrol edilir.

Yerel tarifenin geçerlilik dönemi 9 Temmuz 2026 – 9 Temmuz 2027. GTFS ile [belediyenin sefer sıklıkları](https://openapi.izmir.bel.tr/api/metro/sefersaatleri) arasında fark var. Evka 3 kalkışlarındaki aralıklar karşılaştırılır ve fark varsa panelde uyarı görünür. Geri sayım GTFS saatlerini kullanır. [İşletmenin sefer planı](https://www.izmirmetro.com.tr/sefer-plani) ayrıca kontrol edilebilir.

Tarifeyi güncellemek için proje kökünde `python tools/update_metro.py` çalıştırıp üretilen `data/metro-schedule.json` dosyasını yayımlayın. Ray geometrisi bağımsızdır. `data/metro-track.geojson`, OpenStreetMap M1 ray güzergâhından çıkarılan 23 parçayı içerir.

## Tramvay

Tramvay sekmesinden Konak, Karşıyaka, Çiğli İç Hat (Mavi), Çiğli Dış Hat (Kırmızı) veya Karşıyaka Ring (Turuncu) seçilebilir. Her hat kendi durak seçimini hatırlar. Kara ve deniz peronları yön seçimine göre belirlenir. Konak’ta tek yönlü duraklar nedeniyle doğrudan gidilemeyen durak çiftlerinde sefer gösterilmez.

**Saatler ve araç konumları tahminidir.** [Tram İzmir GTFS](https://www.tramizmir.com/gtfs/rail-tramizmir-gtfs.zip) takvimi 16 Temmuz 2026 – 16 Temmuz 2027 dönemini kapsar. [Belediyenin sefer aralıkları](https://openapi.izmir.bel.tr/api/tramvay/seferler/1) ile GTFS kalkışları farklıysa ilk kalkıştan itibaren her saat diliminin sıklığı kullanılır. Mavişehir → Ataşehir için sıklık verisi bulunmadığından GTFS kullanılır. Ara durak süreleri GTFS kesit sürelerinin medyanından hesaplanır. Özel gün değişiklikleri ve gerçek zamanlı aksamalar yansımayabilir.

Çiğli’de GTFS sırası ile belediyenin [iç hat](https://openapi.izmir.bel.tr/api/tramvay/istasyonlar/5) ve [dış hat](https://openapi.izmir.bel.tr/api/tramvay/istasyonlar/6) durak sıraları farklıdır. Harita belediyenin yönünü izler. GTFS’te eksik olan Flamingo – Nazım Hikmet Ran süresi ray uzunluğu ve hattın medyan hızından tahmin edilir. Flamingo üzerinden devam etmek gerektiğinde aynı aracın devamı varsayılmaz. Varış hesabına bir sonraki uygun kalkışa kadar bekleme eklenir. Araç simgesi Flamingo’da sona erer.

Proje kökünde `python tools/update_tramvay.py` komutu `data/tramvay-schedule.json` dosyasını yeniler. Araç sekiz yönün duraklarını `data/tramvay-track.geojson` ile karşılaştırır. Durak sırası değiştiğinde ray kesitlerini yeniden doğrulamak gerekir.

## İZDENİZ

Yolcu vapuru için Bostanlı → Alsancak, arabalı vapur için Bostanlı → Üçkuyular seçilebilir. Karşı yönde de çalışır. Turkuaz çizgi sıradaki seferin güzergâhını, kesikli çizgiler diğer deniz bağlantılarını gösterir. Her bağlantıda her gün sefer olmayabilir. İskelelerdeki İZBAN ve Metro bağlantıları yürüyüş gerektirebilir.

[İZDENİZ sefer saatleri](https://acikveri.bizizmir.com/tr/dataset/vapur-hareket-saatleri) ve [iskeleler](https://acikveri.bizizmir.com/tr/dataset/izdeniz-vapur-iskeleleri) [belediyenin API’sinden](https://openfiles.izmir.bel.tr/470532/docs/izdeniz-WebServisKullanimDokumani_1.0.pdf) alınır. İskele kalkış listesi, iki iskele arasındaki tarife ve ara iskele saatleri eşleştirilir. Gemi konumu, doğrulanabilen bölümlerde tarifeye göre tahmin edilir. Gerçek GPS veya AIS verisi kullanılmaz. Yalnızca servisin açıkça bildirdiği iptaller geri sayımdan çıkarılır. Özel gün tarifeleri ve anlık değişiklikler eksik olabilir.

## ESHOT

**ESHOT** sekmesi 446 hattında İlkevler → Bostanlı İskele seçimiyle açılır. Hat başlığına dokunup hat numarası, hat adı, durak adı veya durak kodu girin. Örneğin `21056` İlkevler durağıdır. Dönüşte karşı peronun kodu `21055` olur. Yalnızca seçtiğiniz hattın yol çizgileri yüklenir. Geçerli bir durak çifti seçtiğinizde kalın yeşil çizgi gideceğiniz bölümü gösterir.

### Yakınımda

Herhangi bir ulaşım sekmesinde haritadaki mavi oka veya ESHOT ekranında **Yakınımda** düğmesine dokunun. Konum izni yalnızca bu işlemle istenir. Tarayıcı konumu HTTPS gerektirir. Konum izni vermeden arama yapmak için **Haritadan seç** ile bir noktaya dokunabilirsiniz. Mavi nokta arama merkezidir. Cihaz konumunda mavi çember, bildirilen doğruluk yarıçapını gösterir.

**Tümü** seçeneği 250 m, 500 m veya 1 km içindeki istasyon, iskele ve durakları kuş uçuşu mesafeyle sıralar. Listeyi İZBAN, Metro, Tramvay, Vapur veya Otobüs ile filtreleyin. İlk üç sonuç ve seçilen nokta için sefer bilgisi gösterilir. Durağa dokununca diğer yönler de açılır. Bir yönü seçtiğinizde ilgili hatta geçilir. **Hatlar** ile önceki harita görünümüne dönün. Telefonda başlığı sürükleyerek paneli boyutlandırabilirsiniz.

- İZBAN, Metro ve Tramvay için bir sonraki durağa göre yön ve tahmini kalkış gösterilir. Raylı sistemlerde süreler tarifeden hesaplanır.
- Vapur kartında iskele tarifesindeki iptal edilmemiş kalkışlar gösterilir. Bugün sefer kalmadıysa yarının tarifesi kontrol edilir.
- ESHOT kartlarında yaklaşan araçların kalan durak sayısı gösterilir. Hat numarasına dokunarak canlı takibe geçebilirsiniz.

Konum tek seferlik alınır ve kalıcı olarak kaydedilmez. Belediye servislerine gönderilen durak, istasyon ve iskele kodları yaklaşık konumu gösterebilir. İstek sınırları ve bağlantı sorunları yenilemeyi geciktirebilir. Sayfa arka plandayken periyodik yenilemeler durur.

### Akıllı sefer önerileri

**Yakınımda → Yürüyüş** ekranında önce yürüme süresine göre sıralanmış duraklar açılır. Geçerli bir tarife ve yaya rotası varsa önümüzdeki 90 dakikadaki kalkışlar değerlendirilir. Hemen yola çıkacağınız varsayılır.

- **Yetişebilirsin** ifadesi, yürüyüş ve biniş payı sonrasında en az 2 dakika kaldığını gösterir. Daha az zaman kaldığında **Zaman kısıtlı** görünür. İlk kalkışa süre yetmezse varsa sonraki uygun saat önerilir. Kartın sağındaki geri sayım önerilen kalkışa aittir.
- Hattınızı ve hedefinizi seçtiyseniz **… için sırala** ile o yöndeki durakları en erken yetişilebilir kalkışa göre karşılaştırabilirsiniz. Eşit saatlerde yürüyüşü kısa olan öne çıkar. Aktarmalı tramvay yolculukları karşılaştırılmaz. **Yürüyüş sırasına dön** ile ilk sıralamaya dönebilirsiniz.
- ESHOT için sadece seçili hat ve eşleşen yöndeki duraklarda GTFS kalkışı kullanılır. İZTEK’in bildirdiği kalan durak sayısı ayrı gösterilir ve öneri için dakikaya çevrilmez. İZDENİZ için iskele tarifesinde bildirilen iptaller elenir.
- Bir durak açıldığında **Buradan yürüyerek aktarma** bölümü, ulaşılan yaya ağı noktasından 600 m çevredeki diğer ulaşım türlerini araştırır. Her tür için en fazla 12 dakika süren en kısa yürüyüş gösterilir. Aktarma süresi istasyon içini, beklemeyi ve ikinci araca binişi içermez.

Biniş payları ESHOT ve tramvay için 1, Metro için 2, İZBAN ve yolcu vapuru için 3, arabalı vapur için 5 dakikadır. Bunlar planlama varsayımlarıdır. Konum doğruluk yarıçapı ve yol ağına olan mesafeler için 1,25 m/sn hızla ek süre ayrılır. Konum 5 dakikadan eskiyse, doğruluk yarıçapı 50 m'yi veya yaya ağına uçlardan birinin uzaklığı 25 m'yi aşıyorsa yetişme önerisi verilmez. Haritadan seçilen nokta sabit kabul edilir. Gecikmeler ve kalabalık nedeniyle sonuç değişebilir.

### Tarife denetimi

Metro, Tramvay ve ESHOT için hizmet günü ve takvim istisnaları İzmir tarihine göre kontrol edilir. Geçersiz yerel tarifeden öneri üretilmez. `node tools/check_calendars.mjs` bugünden başlayarak 45 günü tarar. Başlangıç tarihi isteğe bağlıdır (`node tools/check_calendars.mjs 2027-02-06`). Araç ayrıca boş yön tarifelerini, dizinde bulunup sefer kaydı olmayan otobüs hatlarını ve bazı yönlerin takviminin diğerlerinden önce bitmesini denetler. Her yönün kendi hizmet günleri ve istisnaları dikkate alınır. Dönemsel değişiklikleri işletmenin duyurularıyla karşılaştırın.

GitHub Actions'taki **Check transit calendars** her gün İzmir saatiyle 09.17'de veya elle çalışır. İlk eksik güne 31–44 gün kaldığında bilgi, 30 gün veya daha az kaldığında uyarı, 14 gün veya daha az kaldığında hata, son 7 günde kritik hata verir. Hata ve kritik hata durumlarında çıkış kodu 1 olur. İş akışı depodaki veriyi denetler. Güncelleme gerektiğinde resmî kaynağı doğrulayın, ilgili dizinleri ve çevrimdışı dosya listesini yeniden üretin. **Transit regression tests** ana dala gönderilen değişikliklerde ve pull request’lerde il genelindeki yürüyüş denetimi dahil testleri çalıştırır.

#### Tarife güncellemesi ve geri dönüş

[Inspect and stage transit feeds](.github/workflows/refresh-feeds.yml) her gün İzmir saatiyle 07.43’te ESHOT, Metro ve Tramvay arşivlerini ayrı işlerde kontrol eder. Kaynağın SHA-256 değerini ve kayıt sayılarını [son incelenen arşivlerle](tools/gtfs-sources.json) karşılaştırır. ZIP boyutu ve bütünlüğü, durak koordinatları, hizmet günleri, özel günler, hat ve sefer bağlantıları denetlenir. İş özetinden değişiklik sayılarına, 14 gün saklanan raporlardan takvimlere, durak ve hat farklarına ulaşabilirsiniz. 8 Şubat 2027’deki ilk ESHOT boşluğu, 31 Aralık 2026’da incelenen arşivin sınırıdır. İşletmenin seferleri durdurduğu anlamına gelmez.

1. Arşiv değişirse veya iş elle başlatılırsa sürümü ve sağlama değeri sabitlenmiş [MobilityData GTFS Validator](https://github.com/MobilityData/gtfs-validator/releases/tag/v9.0.1) çalışır. Hatalı aday yayımlanmaz. İndirme ya da doğrulama başarısız olursa mevcut sürüm çalışmaya devam eder.
2. Değişen veri ayrı bir klasörde derlenir. Metro ve Tramvay için ek belediye servisleri de gereklidir. ESHOT durak koordinatları değişirse OSM France Ege verisiyle yaya ağı yeniden oluşturulur. Aktarma dizini, sıkıştırılmış veriler ve çevrimdışı paket sürümü birlikte denetlenir.
3. Adayın en az 30 günü kapsaması, 45 günlük pencerede mevcut kapsamı geriletmemesi ve ilk yedi günde aktif yönlerin %10’undan fazlasını kaybetmemesi gerekir. Bunlar inceleme eşikleridir. Uygulama tarihleri kendiliğinden uzatmaz. Mevcut sürüm ve aday ayrı ayrı test edilir. Sabit yolculuk örneklerinin günü kapsam dışına çıktığında testler aynı haftanın gününü yeni ortak takvimde arar.
4. Denetimleri geçen aday, arşiv özetine göre adlandırılan ayrı bir `feeds/` dalına gider. GitHub izin verirse taslak PR açılır. İzin kapalıysa Actions özetindeki bağlantıdan PR açılabilir. Otomatik birleştirme yoktur. Birleştirmeden önce farkları ve işletmenin duyurularını kontrol edin. Eşzamanlı tarife değişikliklerinde son ana dal üzerinden çevrimdışı dosya listesini yeniden üretin.
5. Birleştirme sonrası sorun görülürse tarife değişikliğini GitHub üzerinden **Revert** ile bir bütün olarak geri alın. Bu işlem verileri, kaynak kaydını ve çevrimdışı sürümü birlikte geri getirir. Testler ve Pages dağıtımı tamamlanınca açık uygulama pencerelerini kapatıp çevrimiçi yeniden açın.

Yerelde inceleme için proje dışında yeni bir klasör seçin. İlk komuta `--archive dosya.zip` vererek daha önce indirdiğiniz kaynağı kullanabilirsiniz. İkinci komut yalnız bu klasördeki `candidate` kopyasını günceller. Duraklar değişirse Python ortamında NumPy ve Shapely 2 gereklidir. Mevcut bölgesel dosyayı `--pbf aegean.osm.pbf` ile verebilirsiniz. MobilityData doğrulaması ve tam testler Actions’ta ayrıca çalışır.

```sh
python -B tools/refresh_feeds.py eshot --output ../eshot-review
python -B tools/refresh_feeds.py eshot --output ../eshot-review --stage
```

### Yürüyüş rotası

**Yakınımda → Yürüyüş** ile seçilen yarıçap içindeki tüm duraklar için cihazda rota aranır. Yarıçap kuş uçuşu mesafeye uygulanır. Bulunan rotalar tahmini yürüyüş süresine göre sıralanır. Rota bulunamayan duraklar listenin sonunda kuş uçuşu mesafeyle kalır. Durağa dokunarak mavi noktalı güzergâhı görebilirsiniz. **Duraklara dön** listeyi, **Kuş uçuşu** ilk sıralamayı geri getirir. Filtre ve yarıçap değiştiğinde yürüyüş sıralaması yeniden hesaplanır.

Yaya ağına bağlı OpenStreetMap girişleri, en yakın raylı sistem istasyonu 150 m içinde ve ikinci istasyon en az 25 m daha uzaktaysa o istasyonla eşleştirilir. Birden fazla girişte yürüyüş süresi en kısa olan erişilebilir düğüm kullanılır. Bu eşleme tahminidir. İstasyon içindeki yürüyüş, güvenlik kontrolü ve perona ulaşma süresi hesaba katılmaz. Giriş bulunamazsa istasyon, durak veya iskele koordinatına yakın bir yaya yolu aranır.

Hesaplama tarayıcıdaki bir Web Worker içinde yapılır. Kendi sunucunuzdan veya GitHub Pages üzerinden ağ dizini ve gerekli 5 × 5 km’lik sıkıştırılmış parçalar indirilir. Dosya istekleri yaklaşık bölgeyi gösterebilir. Rota hesabı için koordinatlar harici bir servise gönderilmez. Son 12 parça bellekte tutulur. Ağ verileri yüklenemezse kuş uçuşu listesi çalışmaya devam eder.

Tek bir Dijkstra araması, normal yolda 1,25 m/sn, geçitte 1 m/sn, patikada 0,95 m/sn ve merdivende 0,6 m/sn hız varsayar. İlk yürüyüş için arama sınırı 2.000 saniye (düz yolda en fazla 2,5 km), aktarma için 720 saniyedir. Başlangıç ve durak en yakın uygun yol parçasına en fazla 40 m uzaklıktan eşlenir. Köprü, tünel ve farklı seviyelerde bu sınır 6 m’dir. Yola kadar olan boşluk mesafeye ve süreye katılmaz. Merdivenler ve en az 2 m olan boşluklar ayrıntıda belirtilir. Konum hatası veya eksik kaldırım ve geçit verisi yanlış yol eşleşmesine neden olabilir. Bu bir rota önizlemesidir. Adım adım yönlendirme ve engelsiz erişim garantisi yoktur.

#### Yaya ağı kapsamı

`node --test tests/access.test.mjs` istasyon girişlerinin tek bir istasyonla eşleşmesini ve bağlantısız durak, istasyon ve iskelelerin yakınındaki yaya yollarını denetler. Mevcut veride 115 giriş konum denetimini geçiyor. 167 otobüs durağı, Hilal İZBAN istasyonu, Urla ve Güzelbahçe iskeleleri için uygun yaya bağlantısı bulunamadı. Bu noktalar kuş uçuşu mesafeyle gösterilir. Geometri kontrolü sahadaki girişin açık olduğunu doğrulamaz.

Hilal İZBAN koordinatına en yakın uygun yol yaklaşık 43 m uzakta. Hilal Metro ayrı bir erişim noktasıdır. 806 hattında 50, 803 hattında 37, 770 hattında 35 bağlantısız durak var. Ortak duraklar bir kez sayıldığında toplam 85 durak mevcut 40 m sınırının dışında kalıyor. Bu noktalara elle bağlantı eklemeden önce girişin konumunu, yolun seviyesini ve geçişi hem geometriyle hem sahada doğrulayın.

#### İki aktarma pilotunu doğrulama

[RAPTOR](https://www.microsoft.com/en-us/research/publication/round-based-public-transit-routing/) yaklaşımının bu sınırlı uyarlamasında her tur bir araca daha binmeyi temsil eder. İlk sonuç bulunan turda durulur. Bekleme sınırı nedeniyle ilk araçla kaçırılan bağlantılar için daha geç seferler de saklanır. Yönlü aktarma dizini adayları belirler. Önerilen yürüyüşler güncel yaya ağı üzerinde yeniden hesaplanır. Dizinle uyuşmayan bağlantılar gösterilmez.

`node tools/raptor/benchmark.mjs` önceki taramayla güncel planlayıcıyı aynı cihazda üç kez, çalışma sırasını değiştirerek karşılaştırır. `--details` her yeni güzergâhın durak ve saatlerini de verir. `tools/raptor/sample.json` eski planlayıcıyla belirlenmiş 100 sonuçsuz sorgu ve seçim sırasında bulunan 30 başarılı kontrol içerir. Sabit tohumlu üretici `node tools/raptor/sample.mjs` yalnız tarife dönemi değiştiğinde yeni bir referans grubu hazırlamak içindir.

| Faz 17 ölçütü | Kabul sınırı | Ölçüm |
| --- | --- | --- |
| Önceden sonuçsuz 100 sorgu | En az 10 yeni rota | 28 iki aktarmalı, 3 tek aktarmalı, 69 sonuçsuz |
| Önceden başarılı 30 sorgu | Sonuçlar ve sıralama korunur | 30/30 aynı |
| Sonuçsuz grupta hesaplama süresi, 75. yüzdelik | En fazla %20 artış | 16,60 ms → 14,69 ms |

Ölçüm Node.js 24.22.3 ve Ryzen 7 7800X3D üzerinde yerel dosyalarla yapıldı. Dizin hazırlığı her turda bir kez dahildir. İnternet gecikmesi, harita çizimi ve fiziksel telefon performansı bu sürelerin dışındadır. Rotalar kaynak tarifeler ve yaya ağıyla denetlenir. Araçların o gün fiilen çalışacağı garanti edilmez.

#### Yaya ağını yeniden üretme

Node.js 22.7+, Python 3.10+, NumPy ve Shapely 2 (GEOS 3.10+) ile [OpenStreetMap France Ege dosyasını](https://download.openstreetmap.fr/extracts/europe/turkey/) kullanın. Durak, istasyon veya iskele koordinatları değiştiğinde ağı yeniden üretin. Üretici raylı sistem ve iskele noktalarını `tools/station_points.mjs` üzerinden okur.

```sh
python tools/update_walking.py aegean.osm.pbf
python tools/pack_map.py
node tools/raptor/footpaths.mjs
node tools/build_pwa.mjs
node --test tests/walking.test.mjs tests/access.test.mjs tests/raptor.test.mjs
```

İl genelindeki her eşleşmiş durağı başlangıç alıp 1 km çevresindeki durakları sınamak için aynı testi `WALKING_AUDIT=1` ortam değişkeniyle çalıştırın.

Üretici İzmir il sınırını (OSM 223167), yaya erişim etiketlerini ve ortak düğümleri kullanır. `data/walking/index.json`, işaret ettiği tüm `.bin` dosyaları ve `data/transfers.bin` birlikte yayımlanır. Durak koordinatları, yaya grafı veya yürüme kuralları değişince aktarma dizinini yeniden üretin. `WALKING_AUDIT=1` ile çalışan test tüm dizini yeniden hesaplayıp karşılaştırır. Yenilemede eski dosyaların kalmaması için `--output` ile boş bir klasörde üretip klasörü bütün olarak değiştirin. Türetilmiş yaya veritabanı ODbL 1.0 kapsamındadır. Ayrıntılar [NOTICE](NOTICE) dosyasındadır.

### Canlı otobüsler

Haritada seçili hattın iki yönünde [İZTEK’in hat servisi](https://acikveri.bizizmir.com/dataset/hatta-ait-otobuslerin-anlik-konum-bilgileri) tarafından bildirilen otobüsler görünür. **Tümü** menüsünden gidiş veya dönüş yönünü seçebilirsiniz. Araç sayısının yanındaki saat son sorgu zamanıdır. Servis GPS ölçüm zamanını vermediği için araçların güncelliği ve filonun eksiksiz olduğu garanti edilemez.

Araca dokunarak araç numarasını ve tahmini yönünü görebilirsiniz. Yön, servis kodu, yol çizgisi ve ardışık konumlardan çıkarılır. Özellikle ortak yollarda yanılabilir. Biniş durağındaki kayıtla eşleşen araçlarda kalan durak sayısı ve tahmini süre de gösterilir. Durak simgesini bir otobüs kapatıyorsa **Duraklar** görünümüne geçin.

Konumlar yaklaşık 30 saniyede bir sorgulanır. Akıllı durak ekranında, arka planda ve **Duraklar** görünümünde hat konumu sorguları durur. Hatalarda işaretçiler kaldırılır ve sorgu aralığı uzatılır. Haritada tarife tahminleri canlı araç olarak gösterilmez.

### ESHOT hat duyuruları

Seçili hatta etkin bir duyuru varsa seferlerin üzerinde görünür. Satıra dokunarak tüm başlıkları, geçerlilik aralığını ve kaynağın son güncelleme saatini görebilirsiniz. Favorilerde aynı hat kısa bir uyarıyla işaretlenir. Duyurular seferleri otomatik olarak iptal etmez. Uyarı görünmemesi güzergâhta değişiklik olmadığını garanti etmez.

[İzmir Büyükşehir Belediyesi ve ESHOT açık verisi](https://acikveri.bizizmir.com/tr/dataset/otobus-hattina-ait-duyurular) [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) kapsamında kullanılır. **Refresh ESHOT notices** görevi her gün İzmir saatiyle 02.13 ve 14.13'te çalışacak şekilde ayarlanmıştır. `tools/update_notices.py` CSV sütunlarını, tarihleri ve hat numaralarını doğrular, başlıklardaki fazla boşlukları ve mükerrer satırları temizler. Yalnızca değişen `notices.json` dosyası ayrı `eshot-notices` dalına yazılır. Bozuk veya boş indirme önceki veriyi değiştirmez.

Tarayıcı tüm hatlar için tek bir genel dosya ister. Seçim veya koordinat gönderilmez. Başlangıç saati dahil, bitiş saati hariç tutulur. Zamanlar İzmir saatidir. Kaynağın son değişikliği 24 saat veya daha eskiyse duyuru gösterilmez. Ekranda açıkken güncellik her dakika kontrol edilir. Duyurular çevrimdışı pakete dahil değildir.

### Durakta beklerken

ESHOT haritasında bir durağa dokunun. Durak ekranı [İZTEK durak servisinin](https://openapi.izmir.bel.tr/api/iztek/duragayaklasanotobusler/21050) bildirdiği tüm hatları, en az durak kalandan başlayarak listeler. Aynı hatta birden fazla otobüs varsa ayrı satırlarda görünür. Seçili hattın durakları her ölçekte, diğer hatların durakları ise yakınlaştırma seviyesi 15 ve üzerinde görünür. Aynı yerdeki peronları durak koduyla ayırt etmek için yakındaki duraklar listesini kullanın.

Liste açıkken 30 saniyede bir yenilenir. Görünen saat sorgu zamanıdır. Seçtiğiniz yolculuğu korumak için **Hat ekranı** ile geri dönün. Seçili hattaki başka bir durağı hedef yapmak için **Varış yap** düğmesini kullanın.

### Hat ve tarife bilgileri

[Belediyenin yaklaşan otobüs servisi](https://acikveri.bizizmir.com/tr/dataset/hattin-duraga-yaklasan-otobusleri) seçili hat ve iki durak için sayfa görünürken yaklaşık 30 saniyede bir sorgulanır. **Kalan durak sayısı belediyeden gelir. Dakika ve varış saatleri tahminidir.** Uygulama araç koordinatını beklenen güzergâh kesimiyle karşılaştırır ve kalan süreyi GTFS durak sürelerinden çıkarır. Servis GPS ölçüm saatini vermediği için paneldeki güncelleme süresi yanıtın alınma zamanını gösterir. Trafik ve sefer iptalleri hesaba katılmaz.

Geçersiz koordinatlar, çelişen araç kayıtları ve beklenen kesime 100 metreden uzak noktalar elenir. Yaklaşan araç doğrulanamadığında sefer listesinde tarife tahminleri gösterilir. Aktarma etiketleri yakındaki durakları belirtir ve yürüme mesafesi değişebilir. 768 hattında durak sırası ve güzergâh uyuşmadığından bildirilen araçlar haritada gösterilebilir ancak konuma dayalı varış hesabı yapılmaz.

[Resmî ESHOT GTFS arşivinden](https://www.eshot.gov.tr/gtfs/bus-eshot-gtfs.zip) işlenen veri 439 hat, 11.894 durak ve 871 yön kaydı içerir. Hafta içi takvimi 7 Şubat, cumartesi takvimi 12 Şubat ve pazar takvimi 13 Şubat 2027 tarihinde sona erer. Tarife güncellemek için proje kökünde `python tools/update_eshot.py` çalıştırın. İndirilmiş dosya için `--archive dosya.zip` kullanılabilir. Araç, seferleri doğrulayıp `data/eshot/index.json` arama dizinini, `data/eshot/locations.json` durak koordinatlarını ve hat dosyalarını üretir. `python tools/pack_map.py` ile sıkıştırılmış dizinleri yenileyin. `node --test` ile doğruladıktan sonra güncel verileri birlikte yayımlayın.

`tools/update_eshot.py` ayrıca yolculuk planlayıcısının durak sıralarını ve kalkışlarını içeren `data/journeys.json` dosyasını üretir. Hat dosyalarıyla birlikte güncelleyin. `node --test tests/journeys.test.mjs` bu dizini her hattın özgün verisiyle karşılaştırır.

## Yerelde çalıştırma

Proje klasöründe şu komutu çalıştırın.

```sh
python -m http.server 8011 --bind 127.0.0.1
```

[Haritayı tarayıcıda açın](http://127.0.0.1:8011/). Sayfayı doğrudan dosya olarak açmak GeoJSON verilerinin yüklenmesini engelleyebilir. Leaflet 1.9.4 siteyle birlikte sunulur. Belediye servislerinden güncel sefer ve araç bilgisi almak için internet bağlantısı gerekir.

### Çevrimdışı sürümü güncelleme

Service worker için HTTPS veya aynı cihazda localhost gerekir. Yerel ağdaki düz HTTP adreslerinde çevrimiçi harita kullanılabilir. Uygulama kodu, simge, harita veya tarife değişikliğinden sonra proje kökünde `node tools/build_pwa.mjs` çalıştırın ve üretilen `offline-files.js` dosyasını değişikliklerle birlikte yayımlayın. `node --test tests/pwa.test.mjs` listeyi ve sürüm kimliğini denetler.

Yeni sürümün temel dosyaları birlikte indirilir. İndirme tamamlanamazsa mevcut sürüm korunur. Açık harita sekmeleri ve uygulama pencereleri kapandıktan sonra yeni sürüm etkinleşir. Güncelleme favorileri silmez.

## Konum ve veri paylaşımı

`scripts/locations.js` İZBAN, Metro, Tramvay ve İZDENİZ noktalarını hat verileri hazır olduğunda dizine ekler. ESHOT durakları, durak katmanı veya Yakınımda ekranı ilk kez ihtiyaç duyduğunda yüklenir. Aynı numaralı duraklar ulaşım türüne göre ayrılır. Ortak dizin yakındaki noktaları kuş uçuşu mesafeyle sıralar. Yakınımda ekranı ve yürüyüş rotaları beş ulaşım türünü destekler.

`scripts/requests.js` aynı kaynağa yönelik eşzamanlı istekleri birleştirir. İZBAN tarifeleri 15 dakika, İZDENİZ yanıtları 2 dakika boyunca sınırlı bir önbellekte tutulur. Sekme gizlendiğinde periyodik sefer yenilemesi durur.

## İzmir yol ağı

Genel görünümde ana yollar korunur. 12,5 yakınlaştırma düzeyinden itibaren sokaklar, daha yakında servis ve arazi yolları, ardından yaya yolları, merdivenler ve bisiklet yolları beyaz çizgilerle belirir. Yol ağının görünmesi, yolun araçlara veya yayalara açık olduğu anlamına gelmez.

`data/roads/` içindeki 292 parça [OpenStreetMap](https://www.openstreetmap.org/copyright) verisinden üretilmiştir. Sadece görünüm ve çevresindeki küçük pay için gereken parçalar yüklenir. Yol ayrıntıları canlı harita servisi veya API anahtarı gerektirmez.

Veriyi yenilemek için [Ege bölgesi OSM verisinden](https://download.openstreetmap.fr/extracts/europe/turkey/) İzmir il sınırını (ilişki 223167) GeoJSON geometrisi, `highway` etiketli yolları ise satır başına bir GeoJSON Feature olarak dışa aktarın. Shapely 2 kurulu bir Python ortamında `python tools/update_roads.py izmir-boundary.json roads.geojsonseq` komutunu çalıştırın. Üretilen dizini ve parçaları birlikte doğrulayıp yayımlayın.

Harita, yollar, ESHOT durak dizinleri veya yaya ağı değiştiğinde `python tools/pack_map.py` ile 100.000 bayt ve üzerindeki katmanların sıkıştırılmış kopyalarını yeniden üretin. Yol koordinatları kayıpsız fark kodlamasından sonra gzip ile sıkıştırılır. Diğer katmanlar gzip ile saklanır. `data/packed/` dizinini asıl dosyalarla birlikte yayımlayın. Tarayıcı sıkıştırılmış parçayı açamazsa özgün dosyaya döner. `node --test tests/performance.test.mjs` sıkıştırılmış verileri kaynaklarıyla karşılaştırır.

## Proje yapısı

[Lisans](LICENSE) kapsamında izin verilen yayınlarda kökteki `index.html`, `LICENSE` ve `NOTICE` dosyaları ile aşağıdaki dört klasörü dizin yapısını koruyarak kopyalayın.

- `assets/` — Hat banner’ları, simgeler ve Leaflet dağıtımı
- `data/` — Raylar, harita katmanları ve yerel tarifeler
- `scripts/` — Uygulama, harita çizimi, ray konum hesabı ve hat servisleri
- `styles/` — Mobil ve masaüstü arayüzü

`design/originals/` kaynak çizimleri, `tools/` tarife güncelleme araçlarını, `tests/` ise otomatik kontrolleri içerir. Testler için proje kökünde Node.js 22.7+ ile `node --test` çalıştırın.

İZBAN seçildiğinde [ücret iadesi](https://www.izmir.bel.tr/tr/toplu-ulasim-kartlari/537/82) için inişte kartı turuncu cihaza okutma hatırlatması görünür.

## License / Lisans ve Kullanım Koşulları

Copyright (c) 2026 Celal Burak Süzmetaş

Kaynak kodunu herkes inceleyebilir. Bireyler kendi adlarına, ticari, kurumsal veya resmî amaç taşımadan projeyi kişisel kullanım, öğrenim ve araştırma için ücretsiz çalıştırabilir ve değiştirebilir. Aynı koşullarla diğer bireylere ücretsiz kopya verirken telif bildirimlerini, [LICENSE](LICENSE) ve [NOTICE](NOTICE) dosyalarını koruyun ve değişikliklerinizi belirtin.

**Belediyeler, kamu kurumları, özel şirketler ve diğer kuruluşlar için önceden yazılı izin gerekir.** Kurum içi denemeler, ücretsiz hizmetler, kurumsal eğitim ve yüklenici aracılığıyla yapılan entegrasyonlar da buna dahildir. Bireylerin ticari veya resmî kullanımı da izne tabidir.

İzin talepleri için [buraksuzmetas@hotmail.com](mailto:buraksuzmetas@hotmail.com) adresine kullanım amacınızı, kapsamı, süreyi ve talep ettiğiniz hakları yazın.

**Source-available.** Anyone may inspect the code. Non-commercial personal use and individual study are free under [LICENSE](LICENSE). Municipalities, public bodies, companies and other organizations need prior written permission, as does any commercial or official use.

Bu özel lisans taslaktır. Hukuki geçerliliği ve uygulanabilirliği için bilişim hukuku ve FSEK alanında uzman bir avukat tarafından incelenmelidir. Üçüncü taraf veri ve yazılımlarının ayrı koşulları [NOTICE](NOTICE) dosyasında belirtilmiştir.

## Veri kaynakları

- İzmir Büyükşehir Belediyesi [istasyon listesi](https://openapi.izmir.bel.tr/api/izban/istasyonlar) ve [İZBAN sefer saatleri](https://acikveri.bizizmir.com/tr/dataset/izban-banliyo-hareket-saatleri) servislerini sağlar. [API belgesi](https://openfiles.izmir.bel.tr/471310/docs/izban-WebServisKullanimDokumani_1.0.pdf) ve [Aliağa – Karşıyaka örnek yanıtı](https://openapi.izmir.bel.tr/api/izban/sefersaatleri/1/15) üzerinden veri biçimini inceleyebilirsiniz.
- Ray ve vapur güzergâhları ile yerel harita verileri © [OpenStreetMap katkıda bulunanlar](https://www.openstreetmap.org/copyright), ODbL 1.0. Arka plan [OpenStreetMap Fransa Ege arşivinden](https://download.openstreetmap.fr/extracts/europe/turkey/) türetilmiştir. Haritadaki kaynak atfı görünür tutulmalıdır.
- İzmir çevresindeki kıyılar [Natural Earth 1:10m Land](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/) verisiyle tamamlanmıştır.
