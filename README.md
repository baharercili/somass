# SOMASS mağaza planlayıcısı

- [Canlı düzenleyici](https://baharercili.github.io/somass/editor/): güncel başlangıç planında 204 yerleşim öğesi ve 27 duvar.
- [Müşteri görünümü](https://baharercili.github.io/somass/view/): korunan önceki 165 öğeli plan; yalnız görüntüleme.
- Katalog: 309 SOMASS ürünü. Kaldırılmış Zara halılarının model ve görsel paketleri bu yayında bulunmaz.

Düzenleyici değişiklikleri kullanılan tarayıcıda saklar. Başka cihazda devam etmek veya kalıcı yedek tutmak için düzenlenebilir JSON dosyasını kaydedin; devam ederken **Plan aç** ile yükleyin. Müşteri görünümünde düzenleme ve kayıt aracı yoktur.

## Kaynak paketi ve yayın

Bu depo, doğrulanmış uygulama kaynağını `somass-source.part-*` parçalarında saklar. `somass-source-manifest.json`, parçaların ve kaynak arşivinin boyutları ile SHA-256 değerlerini tanımlar. Müşteri görünümünün mevcut paket parçaları ayrıca korunur.

GitHub Actions iş akışı parçaları doğrular, kaynağı `_source/` klasörüne güvenle açar, mevcut müşteri paketlerini ekler ve sıkı derlemeyi çalıştırır. Yalnız `_source/_site/` çıktısı GitHub Pages ile yayımlanır. Depo kökünde doğrudan çalıştırılacak bir `tools/` klasörü bulunmaz.

Yeniden yayın için güncel kaynak parçaları ve bunlarla eşleşen manifest birlikte depoya eklenmelidir. Manifest veya `.github/workflows/pages.yml` değişince yayın çalışır; **Actions → Publish full SOMASS project → Run workflow** ile de başlatılabilir. Pages kaynağı **GitHub Actions** olmalıdır.

Özel ölçüm fotoğrafları, yerel kayıt bağlantıları ve erişim anahtarları kaynak paketine dahil değildir. Duvarlar, yerleşim, ölçüler, kalan ürün geometrileri ve malzemeleri bu yayın sırasında değiştirilmez.


## Modüler koltuk oluşturucu

- [Koltuk oluşturucu](https://baharercili.github.io/somass/sofa/): modüller, kumaşlar, ahşap seçenekleri ve ara sehpalarla kendi kombinasyonunu oluştur.
- [Koltuk kombinasyonları](https://baharercili.github.io/somass/sofa/kombinasyonlar.html): ürün galerileri, ölçüler ve indirilebilir ekip dosyaları.

Koltuk uygulaması bağımsız `sofa-source.part-*` parçaları ve `sofa-source-manifest.json` ile saklanır. Mevcut mağaza düzenleyicisi ve müşteri görünümü aynı yollarında yayımlanmaya devam eder. Yayın, mevcut sıkı derlemenin ardından koltuk paketinin parça, arşiv ve tek tek dosya SHA-256 değerlerini doğrular; yalnız `_source/_site/sofa/` klasörünü ekler. Koltuk manifesti veya `sofa-publish/` araçları değişince aynı yayın iş akışı çalışır.


## Koleksiyonlar

- [Koleksiyonlar inceleme sayfası](https://baharercili.github.io/somass/koleksiyonlar/): 13 koleksiyon, 138 ürün, moodboardlar, malzeme önizlemeleri ve güncel tasarım kararları.
- Bono Yemek Masası'nın özgün GLB modeli doğrudan açılır. Diğer model kayıtları için özgün yerel GLB dosyası veya arşiv klasörü bağlanabilir; dosyalar tarayıcı dışına gönderilmez.

Koleksiyon incelemesi `collections-web.part-*` parçaları ve `collections-web-manifest.json` ile saklanır. Yayın sırasında tüm parça, arşiv ve dosya SHA-256 değerleri doğrulanır; çıktı yalnız `/koleksiyonlar/` dizinine eklenir. Önceki mağaza düzenleyicisi, müşteri görünümü ve koltuk uygulaması korunur. Malzeme, ölçü ve üretim onayları ayrı inceleme kayıtlarıdır.


## Kumaş × Renk Mapping

- [SO-MASS Kumaş × Renk Mapping](https://baharercili.github.io/somass/sofa/fabric-mapping.html): dört kumaş ailesinde 37 onaylı renk, 100 kombin, kapsam matrisi, yan yana algı ve kombin oluşturucu.
- Görseller ve renk adları mevcut malzeme galerisinden gelir. Satış ve birlikte alım bölümleri, tarayıcıda işlenen kullanıcı CSV verisiyle çalışır. Görsel referanslardan hesaplanan CIELAB değerleri fiziksel ölçüm olarak sunulmaz.
