import { enumeration, model, type ModelTexts } from './model-texts.js';

/**
 * The models in Turkish. A test tells what one of them lacks, and which
 * text has no place left (test/i18n/models-tr.spec.ts)
 */
export const MODELS_TR: Record<string, ModelTexts> = {
  AppMetadata: model(
    'Bir dağıtımın çalıştırabileceği uygulama, paketinin tanımladığı gibi: adı, ayarları ve gerektirdiği bileşenler.',
    {
      classType:
        'Her zaman app. Uygulamayı bileşenden ve eklentiden ayırt etmeye yarar.',
    },
  ),
  ElementMetadata: model(
    'Uygulamaların ve bileşenlerin ortak yanları: paketteki bir sınıfın kendini nasıl tanıttığı, hangi ayarları aldığı ve içine hangi bileşenlerin konabildiği.',
    {
      uri: 'Sınıfın adresi. Paketin adından ve sınıfın adından oluşur.',
      className: 'Sınıfın paket kodundaki adı.',
      formerly:
        'Sınıfın önceki paket sürümlerindeki adları. Bunlardan birini kullanan profil, şimdiki adı kullanıyormuş gibi okunur. Türetildiği sınıfın adları burada yer almaz.',
      version: 'Sınıfın geldiği paketin sürümü.',
      displayName:
        "Kullanıcılara gösterilecek ad, varsa kendi dillerinde. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
      iconUrl:
        'Sınıfın simgesi, resim adresi olarak. Genellikle data: ile başlar. Yalnız currentColor ile çizilmiş bir SVG sayfanın rengini alır. Paketin simgesi yoksa bulunmaz.',
      description:
        "Sınıfın ne yaptığının daha uzun açıklaması. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
      readme:
        'Sınıfın README dosyasının paket belgeleri içindeki yolu, örneğin docs/TcpClient/README.md. Paket deposundan okunur, kurulu pakette bulunmaz.',
      variables: 'Kullanıcının değer verebileceği ayarlar, adlarına göre.',
      components:
        'İçine bileşen konabilecek yerler, adlarına göre. Her biri hangi bileşenlerin uyduğunu belirtir.',
      logChannels:
        'Sınıfın, dağıtımın ana günlüğü dışında yazdığı günlük kanalları, adlarına göre.',
      dashboards:
        'Sınıfın panoları, adlarına göre. Her biri ayrı bir sekmede gösterilir.',
      summary:
        "Sınıfın ne işe yaradığı, tek cümleyle. Mağaza kartlarında ve aramada kullanılır. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
      screenshots:
        'Sınıfın mağaza sayfasında gösterilen resimler, paket belgeleri içindeki yollarıyla. En çok 8 tane olabilir. Kurulu pakette bulunmazlar.',
      tags: 'Sınıfı aramada bulmaya ve gruplamaya yarayan sözcükler.',
      permissions:
        'Sınıfın, dağıtımın kendi klasörü dışında sunucuda gerektirdiği izinler. Onu kullanan dağıtıma bunlar ve türetildiği sınıfların izinleri verilir.',
    },
  ),
  VariableMetadataRecord: model('Ayar tanımları, adlarına göre.'),
  VariableMetadata: model(
    'Kullanıcının değer verebileceği bir ayarın tanımı.',
    {
      index: 'Ayarın sırası. Değeri büyük olan önce gösterilir.',
      hotPlug: 'Ayar dağıtım çalışırken değiştirilebiliyorsa true.',
      label:
        "Ayarın gösterilecek adı: düz metin ya da her dil için bir metin ({ en: '...', tr: '...' }). Web arayüzünde ve mağazada okuyanın dilinde gösterilir.",
      description:
        "Ayarın ne için olduğu: düz metin ya da her dil için bir metin ({ en: '...', tr: '...' }).",
      examples: 'Örnek değerler.',
      choice: 'Ayar için sunulan seçenekler.',
      type: 'Ayarın veri türü.',
      variables: 'İçindeki ayarlar. Yalnız iç içe (nested) türde bulunur.',
      format: 'Değerin biçimi. Yalnız tür string ise bulunur.',
      enumValues: 'Verilebilecek değerler. Yalnız tür enum ise bulunur.',
      enumSource:
        'Değerler sunucuya göre değişiyorsa nereden geldikleri. Liste istendiğinde SyncBridge doldurur ve değerler öneri olarak sunulur (enumStrict false). Yalnız tür enum ise bulunur.',
      enumStrict:
        'Değer enumValues içinden biri olmak zorundaysa true. Verilmezse böyledir. false ise listedekiler öneridir ve aynı türden başka bir değer de verilebilir. Örneğin liste okunduktan sonra takılan bir cihazın seri portu da kabul edilmelidir. Yalnız tür enum ise bulunur.',
      isArray: 'Ayar bir değer listesi alıyorsa true.',
      nullable: 'Değer olarak "null" verilebiliyorsa true.',
      minOccurs: 'Listedeki en az öğe sayısı. Yalnız isArray true ise bulunur.',
      maxOccurs:
        'Listedeki en çok öğe sayısı. Yalnız isArray true ise bulunur.',
      managed:
        'Dağıtımın listeye kendisinin satır eklemesine ve belirtilen alanları değiştirmesine izin verir (addConfigRow, updateConfigRow). Yalnız dağıtım çalışırken değiştirilebilen (hotPlug) grup listelerinde bulunur.',
      required: 'Ayar boş bırakılamıyorsa true.',
      default: 'Değer verilmediğinde kullanılan değer.',
      pattern:
        'Değerin uyması gereken düzenli ifade (regex). Yalnız tür string ise bulunur.',
      minValue: 'Verilebilecek en küçük değer.',
      maxValue: 'Verilebilecek en büyük değer.',
      displayWidth: 'Ayarın web arayüzündeki genişliği.',
      formerly:
        'Ayarın önceki modül sürümlerindeki adları. Profilde bu adlardan biriyle yazılmış değer, ayarın kendi değeri yoksa buraya taşınır. Yalnız sonuncusu değil, önceki bütün adlar yazılır.',
      formerlyValues:
        "Önceki modül sürümlerinden beri adı değişen seçenekler, eski değerlerine göre ({ tcp: 'tcp-client' }). Profildeki eski değerin yerine yenisi konur. Yalnız tür enum ise bulunur.",
      ui: 'Ayarın, bir eklenti ayarı olarak SyncBridge ayarlar ekranında nasıl gösterileceği: hidden (gösterilmez) ya da readonly (gösterilir ama orada değiştirilemez). Bu ikisinin değeri yalnız SyncBridge kurulumunda verilir. Belirtilmezse ayar orada gösterilir ve değiştirilebilir.',
    },
  ),
  VariableType: enumeration('Bir ayarın veri türü.'),
  VariableFormat: enumeration('Metin türündeki bir ayarın biçimi.'),
  EnumSource: enumeration(
    'Bir enum ayarının değerlerinin nereden geldiği. Liste istendiğinde SyncBridge doldurur.',
    {
      'serial-ports': 'Sunucunun seri portları, yollarıyla.',
      'network-addresses':
        'Sunucunun IPv4 adresleri. Kendi iç adresi (loopback) dahil değildir.',
      'network-interfaces':
        'Sunucunun ağ arayüzleri, adlarıyla. Kendi iç arayüzü (loopback) dahil değildir.',
    },
  ),
  ManagedMetadata: model(
    'Dağıtımın kendi yapılandırmasındaki bir listede neleri değiştirebileceği.',
    {
      unique:
        'Satırı diğerlerinden ayıran alan: boş bırakılamayan bir metin ya da sayı. Aynı değere sahip bir satır varsa yenisi eklenmez.',
      update:
        'Dağıtımın var olan satırlarda, kullanıcının ekledikleri dahil, değiştirebileceği alanlar. Ayırt edici alan ve sırlar burada yer alamaz. Verilmezse dağıtım yalnız satır ekler.',
    },
  ),
  ElementComponentMetadataRecord: model(
    'Bileşen yerlerinin tanımları, adlarına göre.',
  ),
  ElementComponentMetadata: model(
    'Bir uygulamanın ya da bileşenin içinde, bileşen konabilecek bir yerin tanımı.',
    {
      interfaceUri:
        'Buraya konacak sınıfın sağlaması gereken arayüzün URI değeri.',
      oneOf:
        'Buraya konacak sınıfın sağlayabileceği arayüzler; biri yeterlidir. İki türden birini alan yerler içindir, örneğin bir HL7 istemcisi ya da sunucusu. Yalnız interfaceUri alanını okuyanlar için oraya bunların ilki yazılır.',
      classUri: 'Buraya konması gereken sınıfın URI değeri.',
      version: 'Sınıfın sürümü.',
      formerly:
        'Bu yerin önceki modül sürümlerindeki adları. Profilde bu adlardan biriyle yazılmış bileşen, burada bileşen yoksa buraya taşınır.',
      label:
        "Bu yerin kısa adı: düz metin ya da her dil için bir metin ({ en: 'Mirror stream', tr: 'Ayna akışı' }). Yerin adı geçen her yerde okuyanın dilinde gösterilir. Verilmezse anahtarı sözcüklere ayrılarak kullanılır. spm, paketin locales/ klasöründeki metinleri buna ekler.",
      description:
        "Bu yerin ne için olduğu: düz metin ya da her dil için bir metin ({ en: '...', tr: '...' }). Okuyanın dilinde gösterilir. spm, paketin locales/ klasöründeki metinleri buna ekler.",
      required: 'Buraya bir bileşen konması zorunluysa true.',
      multiple:
        'Buraya birden çok bileşen konabiliyorsa true. Her biri kendi anahtarıyla saklanır: profilin `components` alanında `<slot>[<key>]` biçiminde (`hl7Clients[bed1]`), sınıfın özelliğinde ise anahtarlarına göre. Zorunluysa en az bir bileşen gerekir.',
      hotPlug:
        '`multiple` olan bir yerde bileşenler dağıtım çalışırken eklenebiliyor, kaldırılabiliyor, kapatılıp açılabiliyorsa true. Her biri tek başına başlar ve durur. Çalışırken değiştirilemeyen bir ayarı değişirse yalnız o bileşen yeniden başlar.',
      variables: 'Buraya konan sınıfın, tanımı burada değiştirilen ayarları.',
      variablesOf:
        "oneOf ile tanımlanmış bir yerde yalnız tek bir sınıf için değiştirilen ayarlar, sınıf adına göre: { PacketCapture: { filter: { default: 'udp port 24000' } } }. `variables` ile verilenlerden önceliklidir.",
      components: 'Buraya konan bileşenin kendi içindeki bileşen yerleri.',
      logChannels:
        'Buraya konan sınıfın, konsol kanalı dışındaki günlük kanalları.',
      dashboards: 'Buraya konan sınıfın panoları.',
    },
  ),
  LogChannelMetadataRecord: model(
    'Bir uygulamanın ya da bileşenin günlük kanalları, adlarına göre.',
  ),
  LogChannelMetadata: model(
    'Bir uygulamanın ya da bileşenin yazdığı günlük kanalı.',
    {
      name: 'Kanalın, uygulama ya da bileşen içindeki adı. Kayıtları ve ayarları bu adla saklanır.',
      propertyKey: 'Kanalın atandığı sınıf özelliği.',
      title: 'Kullanıcılara gösterilecek ad.',
      description:
        'Kanalın neyi kaydettiği. Kullanıcılara başlığının yanında gösterilir.',
      kind: 'Kanalın kayıtlarının nasıl gösterileceği.',
      level: 'Metin kanalının kaydettiği en düşük düzey, ayarlanmadıysa.',
      retentionDays: 'Kayıtların saklanacağı gün sayısı, ayarlanmadıysa.',
      enabled: 'Kanal ayarlanmadığında da kayıt yapıyorsa true.',
      events:
        'Kanalın kaydettiği olaylar. Profilde bunlardan bazıları seçilebilir: read ve write (alınan ve gönderilen veri), connect, disconnect ya da uygulamanın veya bileşenin kendi olayları.',
    },
  ),
  LogChannelKind: enumeration(
    'Bir günlük kanalının kayıtlarının nasıl gösterileceği.',
  ),
  LogLevel: enumeration('Günlük düzeyleri.'),
  DashboardMetadataRecord: model(
    'Bir uygulamanın ya da bileşenin panoları. Her biri ayrı bir sekmede gösterilir.',
  ),
  DashboardMetadata: model(
    'Bir uygulamanın ya da bileşenin panosu. Kendi sekmesinde gösterilir.',
    {
      name: 'Panonun, uygulama ya da bileşen içindeki adı.',
      propertyKey: 'Panonun atandığı sınıf özelliği.',
      title:
        "Pano sekmesinin adı. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
      description:
        "Panonun ne gösterdiği. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
      order: 'Aynı uygulamanın ya da bileşenin panoları arasındaki sırası.',
      sections:
        'Pano öğelerinin gruplandığı bölümler, gösterildikleri sırayla.',
      widgets: 'Panonun öğeleri. Her biri hangi bölümde olduğunu belirtir.',
      include:
        'Bu panoda gösterilen, içindeki bileşenlerin panolarından alınmış öğeler.',
    },
  ),
  DashboardSectionMetadata: model('Panonun bir bölümü.', {
    id: 'Bölümün pano içindeki adı.',
    title:
      "Bölümün başlığı. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
    description:
      "Bölümün ne gösterdiği. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
    dynamic: 'Dağıtım çalışırken tanımlanan öğeler buraya konabiliyorsa true.',
  }),
  WidgetMetadata: model('Panonun bir öğesi, örneğin bir kart ya da grafik.', {
    id: 'Öğenin pano içindeki adı. Sınıf özelliğinin adıdır.',
    type: 'Öğenin türü ve türün sürümü: "core.stat@1".',
    title:
      "Öğenin başlığı. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
    description:
      "Öğenin ne gösterdiği. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
    section: 'Öğenin bulunduğu bölüm. Panonun bölümlerinden biridir.',
    size: 'Öğenin ızgarada kapladığı alan.',
    order:
      'Öğenin bölüm içindeki sırası. CSS order gibi çalışır: küçük olan önce gelir, verilmezse 0 sayılır, eşit olanlar yazıldıkları sırada kalır.',
    position:
      'flexible: kendi yüksekliğindeki öğelerin yanına yerleşir, verilmezse böyledir. fixed: tam olarak sırasının gösterdiği yerde durur.',
    properties: 'Öğenin türüne özgü ayarlar.',
    data: 'Öğenin verisi: türü ve sınırları.',
  }),
  WidgetSize: model('Bir öğenin pano ızgarasında kapladığı alan.', {
    width: 'Kapladığı sütun sayısı, 1 ile 4 arasında.',
    maxWidth:
      'Satırında yer varsa genişleyebileceği sütun sayısı, en çok 4. En az genişliği width belirler.',
    height: 'Yükseklik: s, m ya da l.',
  }),
  WidgetDataMetadata: model('Bir pano öğesinin verisi: türü ve sınırları.', {
    kind: 'Verinin türü: value (tek değer), series (zaman serisi), table (tablo) ya da feed (akış).',
    max: 'Saklanacak en çok nokta (series) ya da satır (table, feed) sayısı. Aşılınca en eskiler silinir.',
    window:
      'Serinin kapsadığı süre, saniye olarak. Daha eski noktalar silinir.',
    interval:
      'Serinin nokta aralığı, saniye olarak. count() ile toplanan değer her aralıkta bir nokta olarak yazılır.',
    series: 'Öğenin serileri, adlarına göre. Örneğin bir grafiğin çizgileri.',
  }),
  DashboardIncludeMetadata: model(
    'Bu panoda gösterilen, bir bileşenin panosundan alınmış öğeler.',
    {
      component: 'Bileşen, bulunduğu yerin adıyla.',
      dashboard: 'Bileşenin hangi panosu. Verilmezse bütün panoları.',
      widgets:
        'Alınacak öğelerin adları. * işareti herhangi bir karakter dizisinin yerine geçer. Verilmezse hepsi alınır.',
      section:
        'Öğelerin bu panoda konacağı bölüm. Verilmezse bileşenin kendi bölümü kullanılır.',
    },
  ),
  WorkerPermission: enumeration(
    'Bir dağıtımın, kendi klasörü dışında sunucuda yapabilecekleri. Gerektiğini uygulama ya da bileşen bildirir. Biçimi: <subject>:<action>',
    {
      'serial-port:connect': 'Sunucunun seri portlarına bağlanır.',
      'native-code:execute':
        'Native eklentileri (.node) yükler ve çalıştırır. Bunlar Node.js izin modelinin dışında kalır. Böyle bir eklenti içeren modüller içindir.',
      'child-process:spawn':
        'Başka programları başlatır. Bunlar da Node.js izin modelinin dışında kalır.',
      'network:capture':
        'Bir ağ arayüzünden geçen paketleri okur. Paketleri SyncBridge yakalar, yalnız bir yöneticinin onayladığı kadarını.',
    },
  ),
  ComponentMetadata: model(
    'Bir uygulamanın ya da başka bir bileşenin içine konabilen bileşen, paketinin tanımladığı gibi.',
    {
      classType:
        'Her zaman component. Bileşeni uygulamadan ve eklentiden ayırt etmeye yarar.',
      interfaces:
        'Bu bileşenin yerine geçebildiği bileşenlerin URI değerleri. Bunlardan birinin istendiği her yere uyar.',
    },
  ),
  LogChannelSettings: model(
    'Dağıtımın bir günlük kanalının nasıl çalışacağı. Verilmeyen ayarlarda kanalın tanımındaki varsayılanlar geçerlidir.',
    {
      enabled: 'Kanal kayıt yapıyorsa true.',
      enabledUntil:
        'Kanalın kayıt yapmayı bırakacağı zaman, UTC farkıyla birlikte, örneğin 2026-12-22T23:15:00+03:00. Verilmezse süresi yoktur. Kapalı bir kanalı açmaz.',
      level:
        'Metin kanalının kaydettiği en düşük düzey. Bunun altındaki kayıtlar yazılmaz.',
      retentionDays: 'Kayıtların silinmeden önce saklanacağı gün sayısı.',
      events:
        'Kanalın kaydedeceği olaylar, örneğin read, write, connect ya da disconnect. Kanalın sunduklarından seçilir. Verilmezse hepsi kaydedilir.',
    },
  ),
  LogChannelSettingsRecord: model(
    'Bir uygulamanın ya da bileşenin günlük kanallarının ayarları, kanal adına göre.',
  ),
  LogOptions: model(
    'Bir dağıtımın ya da bileşenlerinden birinin günlük ayarları.',
    {
      level:
        'Günlüğe yazılan en düşük düzey. Bileşende verilmezse dağıtımınki, dağıtımda verilmezse sunucununki geçerlidir.',
      errorStack:
        'Hata kayıtlarına yığın bilgisi ekleniyorsa true. Dağıtımın kendi ayarlarından okunur. Verilmezse sunucunun ayarı geçerlidir.',
      channels:
        'Günlük kanallarının ayarları, kanal adına göre. Burada olmayan kanal varsayılan ayarlarıyla çalışır.',
    },
  ),
  PluginMetadata: model(
    'SyncBridge işlevlerini genişleten bir eklenti, paketinin tanımladığı gibi: ayarları ve bir yöneticinin onaylaması gereken izinleri.',
    {
      classType:
        'Her zaman plugin. Eklentiyi uygulamadan ve bileşenden ayırt etmeye yarar.',
      name: 'Eklentinin yapılandırmadaki adı, plugins.<name> içinde geçtiği gibi. Kurulu iki paket aynı adı kullanamaz.',
      className: 'Sınıfın paket kodundaki adı.',
      title:
        "Kullanıcılara gösterilecek ad. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
      description:
        "Eklentinin ne yaptığının daha uzun açıklaması. Tek bir metin ya da { en: '...', tr: '...' } gibi her dil için bir metin içeren nesne.",
      readme:
        'Eklentinin README dosyasının paket belgeleri içindeki yolu, örneğin docs/AuditPlugin/README.md. Paket deposundan okunur, kurulu pakette bulunmaz.',
      settings:
        'Eklentinin aldığı ayarlar, adlarına göre. Değerleri plugins.<name> altında saklanır.',
      permissions:
        'Eklentinin kendi veri klasörü dışında gerektirdiği izinler. Yöneticiler listeyi görür ve onaylamadıkça hiçbiri verilmez.',
      hosts:
        'Eklentinin bağlandığını bildirdiği ağ adresleri. Yöneticiler bunları görür ve onaylar, ancak başka adreslere yapılan bağlantılar henüz engellenmez.',
    },
  ),
  PluginPermission: enumeration(
    'Bir eklentinin kendi veri klasörü dışında yapabilecekleri. Gerektiğini eklenti bildirir, bir yönetici onaylar. Biçimi: <subject>:<action>',
    {
      'worker:read-summary':
        'Dağıtımların özetini okur: kimlikleri, adları, durumları, uygulamaları ve olayları. Yapılandırmalarını okuyamaz.',
      'worker:add-env':
        'Her dağıtımın başlatıldığı ortam değişkenlerine yenilerini ekler.',
      'log:read':
        'Bütün günlük kayıtlarını okur. Dağıtımların mesajları ve içlerindeki veriler de buna dahildir.',
      'network:connect': 'Ağa bağlanır, bildirdiği adreslere.',
      'child-process:spawn':
        'Node.js izin modelinin dışında kalan başka programları başlatır.',
      'native-code:execute':
        'Native eklentileri (.node) yükler ve çalıştırır. Bunlar Node.js izin modelinin dışında kalır.',
    },
  ),
  Profile: model(
    'Bir dağıtımın yapılandırması: çalıştırdığı uygulama, ayarlarının değerleri ve oluştuğu bileşenler.',
    {
      id: 'Profilin benzersiz kimliği. Dağıtımın kimliği de budur. Hiçbir zaman değişmez.',
      displayName: 'Dağıtımın kullanıcılara gösterilecek adı.',
      appUri:
        'Dağıtımın çalıştırdığı uygulamanın URI değeri, örneğin @syncbridge/builtins:IOBridge.',
      appVersion:
        'Uygulamanın sürüm aralığı, semver biçiminde (https://semver.npmjs.com/). Dağıtım bu aralıktaki kurulu en yeni sürümü çalıştırır. Verilmezse kurulu en yeni sürüm kullanılır.',
      packageVersions:
        'Bileşenlerin geldiği paketlerin sürüm aralıkları, paket adına göre. Burada olmayan paketin kurulu en yeni sürümü kullanılır. Uygulamanın bağımlı olduğu paketler ayrıca uygulamanın kendi aralığında kalır. Uygulamanın kendi paketi burada değil, appVersion ile belirlenir.',
      writtenWith:
        'Değerlerin son kaydedildiği uygulama sürümü. SyncBridge her kayıtta kendisi yazar ve değerleri daha yeni bir sürüme taşırken kullanır.',
      group:
        'Dağıtımın listelendiği grubun adı. Verilmezse dağıtım bir gruba ait değildir.',
      description: 'Dağıtımı kullanacak kişiler için notlar.',
      iconUrl:
        'Dağıtımın simgesi olarak gösterilecek resmin adresi. Verilmezse uygulamanın kendi simgesi gösterilir.',
      values: 'Uygulamanın ayarlarının değerleri, ayar adına göre.',
      components:
        'Uygulamayı oluşturan bileşenler, bulundukları yerin adına göre.',
      settings:
        'Dağıtımın nasıl çalıştırılacağı: otomatik başlatma, günlük ayarları ve kaynak sınırları.',
    },
  ),
  ProfilePackageVersions: model(
    'Dağıtımın, bileşenlerinin geldiği paketlerden kullanacağı sürümler. Paket adına göre, her biri bir semver aralığı.',
  ),
  ProfileComponentRecord: model('Bileşenler, bulundukları yerin adına göre.'),
  ProfileComponent: model(
    'Dağıtımın yapılandırmasına konmuş bir bileşen: hangi sınıf olduğu ve ona verilen değerler.',
    {
      uri: 'Bileşen sınıfının URI değeri.',
      label:
        'Kullanıcının bileşene verdiği ad. Bulunduğu yerin adı yerine gösterilir. Çok sayıda bileşen alan yerler içindir, örneğin bir yatak listesinde Yatak 3.',
      identity:
        'Kullanıcının bileşene verdiği ve değiştirebildiği kimlik. Uygulama bununla bileşeni dışarıdaki bir şeyle, örneğin bir cihazla eşleştirir. Aynı yerdeki bileşenler arasında benzersizdir.',
      writtenWith:
        'Değerlerin son kaydedildiği bileşen sürümü. SyncBridge her kayıtta kendisi yazar ve değerleri daha yeni bir sürüme taşırken kullanır.',
      values: 'Bileşenin ayarlarının değerleri, ayar adına göre.',
      components:
        'Bu bileşenin içine konmuş bileşenler, bulundukları yerin adına göre.',
      settings:
        'Bileşenin kendi değerleri dışındaki ayarları, örneğin günlük ayarları.',
      disabled:
        'Dağıtım çalışırken bileşen kullanılmayacaksa true. Yapılandırması saklanır. Verilmezse bileşen kullanılır.',
    },
  ),
  ProfileComponentSettings: model(
    'Bir bileşenin kendi değerleri dışındaki ayarları, örneğin günlük ayarları.',
    {
      logs: 'Bileşenin günlük ayarları. Verilmeyenlerde dağıtımın ayarları geçerlidir.',
    },
  ),
  ProfileSettings: model(
    'Dağıtımın nasıl çalıştırılacağı: kendiliğinden başlayıp başlamayacağı, günlüğüne ne yazacağı ve makinenin ne kadarını kullanabileceği.',
    {
      autostart:
        'Dağıtım SyncBridge ile birlikte başlıyorsa true. Verilmezse kendiliğinden başlamaz.',
      logs: 'Dağıtımın günlük ayarları. Verilmezse sunucunun ayarları geçerlidir.',
      resources:
        'Dağıtımın kullanabileceği işlemci, bellek, disk ve süreç sınırları. Verilmezse sınır yoktur.',
    },
  ),
  ProfileLogOptions: model(
    'Dağıtımın günlük ayarları. Günlüğün diskte kaplayabileceği yer de buradadır.',
    {
      pipeToMain:
        'Artık kullanılmıyor. Dağıtımın kayıtları kendi günlüğünde tutulur.',
      maxSize:
        'Dağıtımın günlüğünün diskteki en büyük boyutu, bayt olarak. Verilmezse sunucunun ayarı geçerlidir.',
    },
  ),
  ProfileResourceOptions: model(
    'Dağıtımın makineden en çok ne kadar kullanabileceği. Verilmeyen sınır uygulanmaz. Sınırı aşan dağıtım yavaşlatılır ya da ona daha fazlası verilmez. Yalnız memoryMax dağıtımı sonlandırır.',
    {
      nice: 'Dağıtımın işlemci önceliği, Linux nice değeri olarak: -19 (en yüksek) ile 19 (en düşük) arasında. 0 olağan önceliktir. Diğer sistemlerde en yakın öncelik kullanılır. SyncBridge her zaman önceliklidir.',
      cpuQuota:
        'Dağıtımın kullanabileceği en çok işlemci zamanı, bir çekirdeğin yüzdesi olarak. 100 tam bir çekirdek, 150 bir buçuk çekirdektir. Sınıra ulaşan dağıtım yavaşlar.',
      memoryHigh:
        'Dağıtımın yavaşlatılacağı ve bellek boşaltmaya zorlanacağı bellek kullanımı, bayt olarak. Bunu aşan dağıtım sonlandırılmaz.',
      memoryWarning:
        'Kullanıcıların uyarılacağı bellek kullanımı, bayt olarak. Başka bir etkisi yoktur.',
      memoryMax:
        'Dağıtımın sonlandırılacağı bellek kullanımı, bayt olarak. Son çare olarak düşünülmüştür.',
      ioWeight:
        'Disk meşgulken dağıtımın diskten alacağı pay, 1 (en düşük) ile 10000 (en yüksek) arasında. 100 olağan paydır. Yalnız disk zamanlayıcısı ağırlıkları destekliyorsa etkilidir, örneğin Linux üzerinde BFQ.',
      tasksMax:
        'Dağıtımın en çok kaç süreci ve iş parçacığı olabileceği. Sınıra ulaşınca yenilerine izin verilmez, çalışanlar sürer. En az 32 olmalıdır, çünkü bir dağıtım çalışmak için 10 ile 30 arasında iş parçacığı kullanır.',
    },
  ),
  ServiceStatus: enumeration(
    'Bir dağıtımın ya da bileşenlerinden birinin çalışma durumu ve çalışmasını engelleyen şey.',
    {
      stopped: 'Çalışmıyor.',
      starting: 'Başlıyor ya da kopan bağlantısını yeniden kuruyor.',
      started: 'Çalışıyor, bilinen bir sorunu yok.',
      unhealthy:
        'Çalışıyor, ama gerektirdiği bir şey çalışmıyor. Ne olduğunu durum mesajı söyler.',
      stopping: 'Duruyor.',
      invalid:
        'Başlayamıyor, çünkü yapılandırmasında bir hata var ya da kurulumu başarısız oldu. Nedenini durum mesajı söyler.',
      'needs-init':
        'Yapılandırmasının gerektirdiği paketler henüz kurulu değil. Dağıtımın kurulumu yapılınca kurulurlar.',
      initializing: 'Gerektirdiği paketler kuruluyor.',
      'needs-config':
        'Bir kullanıcı zorunlu bir ayarı ya da bileşeni doldurmadan başlayamaz.',
    },
  ),
  HostPermission: enumeration(
    'Bir kullanıcının sunucuda yapabilecekleri. Console kullanıcılarına Console verir, sunucunun kendi kullanıcılarında rolleri belirler.',
    {
      'host.workers.view':
        'Dağıtımları, günlüklerini, yapılandırmalarını ve ayarları görür.',
      'host.workers.control':
        'Dağıtımları başlatır, durdurur ve kurulumlarını yapar.',
      'host.workers.configure':
        'Dağıtımların yapılandırmasını ve günlük kanallarını değiştirir.',
      'host.workers.create': 'Dağıtım ekler.',
      'host.workers.delete': 'Dağıtımları kaldırır.',
      'host.settings': 'Sunucunun ayarlarını değiştirir, paket yükler.',
      'host.updates': 'SyncBridge sürümünü günceller.',
      'host.users': 'Sunucunun kendi kullanıcılarını yönetir.',
      'host.system':
        'Sunucuyu Console ile eşleştirir, geri yükler ve SyncBridge hizmetini yeniden başlatır.',
      'hosts.install': 'Paket deposundan paket kurar.',
    },
  ),
};
