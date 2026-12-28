import { getFaseFromKelas } from "../types";

export interface EkstraPhaseTp {
  tp: [string, string, string];
  utama: string; // Frasa keterampilan utama untuk predikat A/B
  dasar: string; // Frasa keterampilan dasar untuk predikat C/D
}

export interface EkstraTpEntry {
  key: string;
  nama: string;
  keywords: string[];
  attitudeTag: "sportif" | "kreatif" | "aktif";
  fase: {
    A: EkstraPhaseTp;
    B: EkstraPhaseTp;
    C: EkstraPhaseTp;
  };
}

export const EKSTRA_TP_CATALOG: EkstraTpEntry[] = [
  {
    key: "pramuka",
    nama: "Pramuka SD",
    keywords: ["pramuka", "scout", "siaga", "penggalang"],
    attitudeTag: "aktif",
    fase: {
      A: {
        tp: [
          "Mengenal salam, lambang, dan tata tertib latihan Pramuka.",
          "Menunjukkan disiplin dan kerja sama dalam barung.",
          "Membiasakan kebersihan diri dan kerapian alat."
        ],
        utama: "salam, lambang, dan tata tertib latihan Pramuka serta kerja sama dalam barung",
        dasar: "salam, lambang, dan tata tertib dasar latihan Pramuka"
      },
      B: {
        tp: [
          "Mengamalkan Dwisatya dan Dwidarma sehari-hari.",
          "Mempraktikkan PBB dasar, tepuk, dan lagu daerah/nasional.",
          "Mengenali arah mata angin, denah, dan keselamatan dasar."
        ],
        utama: "pengamalan Dwisatya dan Dwidarma serta praktik PBB dasar, tepuk, dan pengenalan arah mata angin",
        dasar: "Dwisatya, Dwidarma, dan PBB dasar dalam kegiatan Pramuka"
      },
      C: {
        tp: [
          "Mengamalkan Trisatya dan Dasadarma dalam regu.",
          "Menguasai simpul/ikatan dasar, sandi, kompas, dan P3K ringan.",
          "Mengikuti kegiatan beregu (jelajah/kemah/bakti) dengan aman."
        ],
        utama: "simpul/ikatan dasar, sandi, kompas, P3K ringan, serta pengamalan Trisatya dan Dasadarma dalam regu",
        dasar: "simpul/ikatan dasar, sandi, dan pengamalan dasar Trisatya serta Dasadarma"
      }
    }
  },
  {
    key: "btq",
    nama: "BTQ SD",
    keywords: ["btq", "baca tulis al-qur", "baca tulis alqur", "baca tulis qur", "tahfidz", "iqro"],
    attitudeTag: "aktif",
    fase: {
      A: {
        tp: [
          "Mengenal huruf hijaiyah tunggal dan harakat dasar.",
          "Menulis huruf hijaiyah terpisah dengan rapi.",
          "Membiasakan adab membaca dan hafalan surah pendek awal."
        ],
        utama: "pengenalan huruf hijaiyah tunggal, harakat dasar, serta penulisan huruf hijaiyah terpisah dengan rapi",
        dasar: "huruf hijaiyah tunggal dan harakat dasar"
      },
      B: {
        tp: [
          "Membaca kata/kalimat dengan makhraj dasar dan mad sederhana.",
          "Menulis huruf hijaiyah bersambung sesuai kaidah.",
          "Mengenal hukum bacaan dasar dan hafalan pilihan."
        ],
        utama: "membaca kata/kalimat dengan makhraj dasar dan mad sederhana serta menulis huruf hijaiyah bersambung",
        dasar: "makhraj dasar, mad sederhana, dan penulisan huruf hijaiyah bersambung"
      },
      C: {
        tp: [
          "Membaca ayat secara lancar dengan tajwid dan waqaf tepat.",
          "Menulis potongan surah pendek dengan jelas dan rapi.",
          "Mengamalkan adab tilawah dan menuntaskan target hafalan."
        ],
        utama: "membaca ayat dengan tajwid dan waqaf tepat serta menulis potongan surah pendek dengan rapi",
        dasar: "bacaan ayat dengan tajwid dasar dan penulisan surah pendek"
      }
    }
  },
  {
    key: "uks",
    nama: "UKS SD",
    keywords: ["uks", "dokter kecil", "pmr", "kesehatan sekolah"],
    attitudeTag: "aktif",
    fase: {
      A: {
        tp: [
          "Membiasakan cuci tangan, sikat gigi, dan kebersihan diri.",
          "Mengenal makanan sehat dan lingkungan kelas bersih.",
          "Berani melapor kepada guru saat teman sakit/luka ringan."
        ],
        utama: "pembiasaan cuci tangan, sikat gigi, kebersihan diri, serta pengenalan makanan sehat",
        dasar: "kebiasaan hidup bersih dan pengenalan makanan sehat"
      },
      B: {
        tp: [
          "Memahami PHBS dan pencegahan penyakit ringan di sekolah.",
          "Mengenal isi kotak P3K dan fungsi alat kesehatan sederhana.",
          "Membantu menjaga kebersihan kantin, toilet, dan taman sekolah."
        ],
        utama: "pemahaman PHBS, pencegahan penyakit ringan, serta pengenalan isi kotak P3K sederhana",
        dasar: "PHBS dasar dan fungsi alat dalam kotak P3K"
      },
      C: {
        tp: [
          "Mempraktikkan pertolongan pertama luka ringan dan pingsan awal.",
          "Melakukan edukasi PHBS/gizi seimbang bagi teman sebaya.",
          "Berperan aktif sebagai dokter kecil/kader kesehatan sekolah."
        ],
        utama: "praktik pertolongan pertama luka ringan/pingsan awal serta edukasi PHBS dan gizi seimbang",
        dasar: "pertolongan pertama luka ringan dan penerapan PHBS di sekolah"
      }
    }
  },
  {
    key: "paskibra",
    nama: "Paskibra SD",
    keywords: ["paskibra", "paskibraka", "pbb", "baris berbaris"],
    attitudeTag: "aktif",
    fase: {
      A: {
        tp: [
          "Mengenal sikap sempurna, istirahat, dan hormat dasar.",
          "Menunjukkan ketertiban dan fokus saat mendengarkan aba-aba.",
          "Membiasakan kerapian seragam dan disiplin waktu."
        ],
        utama: "sikap sempurna, istirahat, hormat dasar, serta ketertiban mendengarkan aba-aba",
        dasar: "sikap sempurna, istirahat, dan hormat dasar"
      },
      B: {
        tp: [
          "Mempraktikkan PBB dasar di tempat dan langkah tegap sederhana.",
          "Memahami tata upacara bendera dan kekompakan barisan.",
          "Menunjukkan sikap nasionalisme, percaya diri, dan tanggung jawab."
        ],
        utama: "praktik PBB dasar di tempat, langkah tegap sederhana, serta tata upacara bendera",
        dasar: "PBB dasar di tempat dan kekompakan barisan"
      },
      C: {
        tp: [
          "Menguasai PBB berjalan, perubahan arah, dan formasi pasukan.",
          "Melaksanakan tugas pengibaran/penurunan bendera dengan tepat.",
          "Menunjukkan kepemimpinan, ketahanan fisik, dan jiwa korsa."
        ],
        utama: "PBB berjalan, perubahan arah, formasi pasukan, serta tugas pengibaran/penurunan bendera",
        dasar: "PBB berjalan dan formasi dasar pasukan"
      }
    }
  },
  {
    key: "atletik",
    nama: "Atletik SD",
    keywords: ["atletik", "lari", "sprint", "estafet"],
    attitudeTag: "sportif",
    fase: {
      A: {
        tp: [
          "Mengenal gerak lokomotor (jalan, lari, lompat) dasar.",
          "Menunjukkan sikap sportif dan tertib mengikuti pemanasan.",
          "Menjaga keselamatan diri dan merapikan alat latihan."
        ],
        utama: "gerak lokomotor dasar (jalan, lari, lompat) dan ketertiban pemanasan",
        dasar: "gerak lokomotor dasar (jalan, lari, lompat)"
      },
      B: {
        tp: [
          "Mempraktikkan lari jarak pendek, lompat jauh, dan lempar sasaran.",
          "Mengatur keseimbangan dan pendaratan yang aman.",
          "Menunjukkan kerja sama, kejujuran, dan daya juang."
        ],
        utama: "lari jarak pendek, lompat jauh, lempar sasaran, serta teknik pendaratan aman",
        dasar: "lari jarak pendek, lompat jauh, dan lempar sasaran"
      },
      C: {
        tp: [
          "Menguasai teknik sprint/estafet, lompat jauh, dan tolak/lempar dasar.",
          "Menerapkan strategi start, pace, dan keselamatan gerak.",
          "Menjaga kebugaran serta sportivitas saat berlomba."
        ],
        utama: "teknik sprint/estafet, lompat jauh, tolak/lempar dasar, serta strategi start dan pace",
        dasar: "teknik dasar sprint/estafet dan lompat jauh"
      }
    }
  },
  {
    key: "renang",
    nama: "Renang SD",
    keywords: ["renang", "akuatik", "swim"],
    attitudeTag: "sportif",
    fase: {
      A: {
        tp: [
          "Beradaptasi dengan air serta berani membasahi wajah/menahan napas.",
          "Mempraktikkan pengenalan mengapung dan meluncur dengan bantuan.",
          "Mematuhi aturan keselamatan dan disiplin di area kolam."
        ],
        utama: "adaptasi dengan air, teknik mengapung, dan meluncur dengan bantuan secara aman",
        dasar: "adaptasi dengan air dan latihan mengapung/meluncur dasar"
      },
      B: {
        tp: [
          "Mempraktikkan gerak meluncur, kayuhan kaki, dan pernapasan dasar.",
          "Menguasai koordinasi awal gaya bebas atau gaya dada.",
          "Menunjukkan percaya diri dan kepedulian pada keselamatan teman."
        ],
        utama: "gerak meluncur, kayuhan kaki, pernapasan dasar, dan koordinasi awal gaya bebas/dada",
        dasar: "gerak meluncur dan pernapasan dasar di air"
      },
      C: {
        tp: [
          "Menguasai teknik dasar gaya bebas/dada dalam jarak terukur.",
          "Mengatur ritme napas, daya tahan, dan efisiensi gerak di air.",
          "Menerapkan prosedur keselamatan air serta sportivitas."
        ],
        utama: "teknik dasar gaya bebas/dada serta pengaturan ritme napas dan daya tahan di air",
        dasar: "teknik dasar gaya bebas/dada dan pengaturan napas"
      }
    }
  },
  {
    key: "basket",
    nama: "Bola Basket SD",
    keywords: ["basket", "basketball"],
    attitudeTag: "sportif",
    fase: {
      A: {
        tp: [
          "Mengenal cara memegang, memantulkan, dan menangkap bola dasar.",
          "Berpartisipasi aktif dalam permainan gerak berbola sederhana.",
          "Menunjukkan sportivitas dan antusiasme saat latihan."
        ],
        utama: "teknik memegang, memantulkan, dan menangkap bola dasar dalam permainan sederhana",
        dasar: "cara memegang, memantulkan, dan menangkap bola"
      },
      B: {
        tp: [
          "Mempraktikkan dribbling, passing (chest/bounce), dan shooting dasar.",
          "Memahami aturan dasar permainan dan posisi sederhana.",
          "Bekerja sama dalam tim dan menghormati lawan."
        ],
        utama: "dribbling, passing (chest/bounce), dan shooting dasar sesuai aturan permainan",
        dasar: "dribbling, passing, dan shooting dasar bola basket"
      },
      C: {
        tp: [
          "Mengombinasikan dribbling, passing, lay-up/shooting, dan defense dasar.",
          "Menerapkan kerja sama tim serta strategi menyerang/bertahan sederhana.",
          "Menjaga sportivitas, disiplin, dan komunikasi lapangan."
        ],
        utama: "kombinasi dribbling, passing, lay-up/shooting, defense dasar, dan strategi tim sederhana",
        dasar: "dribbling, passing, dan shooting dasar dalam permainan tim"
      }
    }
  },
  {
    key: "tari",
    nama: "Seni Tari SD",
    keywords: ["seni tari", "tari", "dance"],
    attitudeTag: "kreatif",
    fase: {
      A: {
        tp: [
          "Mengenal gerak dasar tubuh sesuai irama musik sederhana.",
          "Menirukan rangkaian gerak tari anak/tradisional pendek.",
          "Berani tampil dengan ekspresi ceria dan tertib."
        ],
        utama: "gerak dasar tubuh sesuai irama musik serta rangkaian tari anak/tradisional pendek",
        dasar: "gerak dasar tubuh mengikuti irama musik sederhana"
      },
      B: {
        tp: [
          "Mempraktikkan keluwesan gerak, tempo, dan pola lantai sederhana.",
          "Menguasai tarian daerah atau kreasi anak secara berkelompok.",
          "Menunjukkan kekompakan dan apresiasi terhadap budaya lokal."
        ],
        utama: "keluwesan gerak, tempo, pola lantai sederhana, dan tarian daerah/kreasi berkelompok",
        dasar: "keluwesan gerak, tempo, dan pola lantai dasar"
      },
      C: {
        tp: [
          "Menampilkan tari tradisi/kreasi dengan teknik, wirasa, dan ekspresi tepat.",
          "Mengatur formasi, dinamika ruang, dan kekompakan panggung.",
          "Berperan kreatif dalam persiapan kostum/properti sederhana."
        ],
        utama: "penampilan tari tradisi/kreasi dengan teknik, wirasa, ekspresi, serta formasi panggung",
        dasar: "teknik dasar dan formasi tari tradisi/kreasi"
      }
    }
  },
  {
    key: "lukis",
    nama: "Seni Lukis/Menggambar SD",
    keywords: ["seni lukis", "lukis", "menggambar", "gambar", "melukis", "seni rupa"],
    attitudeTag: "kreatif",
    fase: {
      A: {
        tp: [
          "Mengenal garis, bentuk dasar, dan warna primer/sekunder.",
          "Menggambar objek sederhana di sekitar dengan rapi.",
          "Membiasakan menjaga kebersihan alat dan ruang berkarya."
        ],
        utama: "pengenalan garis, bentuk dasar, warna primer/sekunder, serta menggambar objek sederhana",
        dasar: "pengenalan garis, bentuk dasar, dan warna"
      },
      B: {
        tp: [
          "Menerapkan komposisi sederhana, proporsi, dan gradasi warna dasar.",
          "Berkarya menggunakan media kering/basah (krayon, pensil warna, cat air).",
          "Menghargai karya sendiri dan mengapresiasi karya teman."
        ],
        utama: "penerapan komposisi, proporsi, gradasi warna, serta berkarya dengan media kering/basah",
        dasar: "komposisi sederhana dan pewarnaan dasar"
      },
      C: {
        tp: [
          "Menghasilkan karya gambar/lukis bertema dengan perspektif dan tekstur dasar.",
          "Mengombinasikan teknik pewarnaan dan detail secara ekspresif.",
          "Menyajikan dan menceritakan ide karya secara percaya diri."
        ],
        utama: "pembuatan karya gambar/lukis bertema dengan perspektif, tekstur, dan teknik pewarnaan ekspresif",
        dasar: "gambar/lukis bertema dan teknik pewarnaan dasar"
      }
    }
  },
  {
    key: "futsal",
    nama: "Futsal SD",
    keywords: ["futsal", "sepak bola", "sepakbola"],
    attitudeTag: "sportif",
    fase: {
      A: {
        tp: [
          "Mengenal kontrol bola dasar menggunakan kaki dan berhenti aman.",
          "Mengikuti permainan menggiring dan menendang bola sederhana.",
          "Menunjukkan sportivitas dan menghargai aturan main."
        ],
        utama: "kontrol bola dasar menggunakan kaki, menggiring, serta menendang bola sederhana",
        dasar: "kontrol bola dasar dan menendang bola"
      },
      B: {
        tp: [
          "Mempraktikkan passing, controlling, dribbling, dan shooting dasar.",
          "Memahami peran posisi sederhana serta batas lapangan futsal.",
          "Bekerja sama dalam tim dan menjaga fair play."
        ],
        utama: "passing, controlling, dribbling, dan shooting dasar sesuai peran posisi futsal",
        dasar: "passing, controlling, dribbling, dan shooting dasar"
      },
      C: {
        tp: [
          "Menguasai kombinasi teknik dasar dengan akurasi dan kecepatan baik.",
          "Menerapkan transisi menyerang/bertahan dan strategi tim sederhana.",
          "Menunjukkan kebugaran, disiplin taktik, dan sportivitas tinggi."
        ],
        utama: "kombinasi teknik dasar futsal dengan akurasi serta strategi transisi menyerang/bertahan",
        dasar: "teknik dasar passing, dribbling, dan strategi tim sederhana"
      }
    }
  },
  {
    key: "silat",
    nama: "Pencak Silat SD",
    keywords: ["pencak silat", "silat", "ipsi"],
    attitudeTag: "sportif",
    fase: {
      A: {
        tp: [
          "Mengenal adab salam, sikap pasang sederhana, dan kuda-kuda dasar.",
          "Melatih keseimbangan, kelenturan, serta fokus saat latihan.",
          "Menunjukkan sikap sopan, jujur, dan mematuhi instruksi pelatih."
        ],
        utama: "adab salam, sikap pasang sederhana, kuda-kuda dasar, serta keseimbangan gerak",
        dasar: "adab salam, sikap pasang, dan kuda-kuda dasar"
      },
      B: {
        tp: [
          "Mempraktikkan kuda-kuda, pukulan, tangkisan, dan tendangan dasar.",
          "Memahami fungsi bela diri untuk pertahanan diri dan kesehatan.",
          "Menunjukkan pengendalian emosi, keberanian, dan sportivitas."
        ],
        utama: "teknik kuda-kuda, pukulan, tangkisan, dan tendangan dasar pencak silat",
        dasar: "kuda-kuda, pukulan, dan tangkisan dasar"
      },
      C: {
        tp: [
          "Menguasai rangkaian jurus dasar/seni dan teknik bantingan/hindaran aman.",
          "Menerapkan ketepatan gerak, tenaga, serta fokus saat peragaan.",
          "Menjunjung tinggi etika pesilat, disiplin, dan tanggung jawab."
        ],
        utama: "rangkaian jurus dasar/seni, teknik bantingan/hindaran aman, serta ketepatan gerak",
        dasar: "rangkaian jurus dasar dan teknik hindaran aman"
      }
    }
  },
  {
    key: "volley",
    nama: "Bola Volley SD",
    keywords: ["bola volley", "bola voli", "volley", "voli"],
    attitudeTag: "sportif",
    fase: {
      A: {
        tp: [
          "Mengenal lempar-tangkap dan pantulan bola voli ringan/plastik.",
          "Melatih koordinasi tangan-mata dan gerak aktif mengikuti bola.",
          "Menunjukkan antusiasme serta kerja sama saat bermain bersama."
        ],
        utama: "lempar-tangkap, pantulan bola voli ringan, serta koordinasi tangan-mata",
        dasar: "lempar-tangkap dan pantulan bola voli ringan"
      },
      B: {
        tp: [
          "Mempraktikkan passing bawah, passing atas, dan servis bawah dasar.",
          "Memahami aturan permainan sederhana serta giliran servis.",
          "Bekerja sama dalam kelompok dan bersikap sportif."
        ],
        utama: "passing bawah, passing atas, dan servis bawah dasar sesuai aturan permainan",
        dasar: "passing bawah, passing atas, dan servis bawah dasar"
      },
      C: {
        tp: [
          "Menguasai servis, passing bawah/atas, dan umpan sederhana secara terukur.",
          "Menerapkan rotasi posisi serta komunikasi tim dalam permainan.",
          "Menjaga daya tahan, sportivitas, dan tanggung jawab regu."
        ],
        utama: "servis, passing bawah/atas, umpan terukur, serta rotasi posisi dalam permainan",
        dasar: "servis dan passing bawah/atas dasar bola voli"
      }
    }
  },
  {
    key: "sinematografi",
    nama: "Sinematografi SD",
    keywords: ["sinematografi", "cinematography", "videografi", "film", "kamera"],
    attitudeTag: "kreatif",
    fase: {
      A: {
        tp: [
          "Mengenal bagian dasar kamera/gawai dan cara memegang stabil.",
          "Merekam objek sederhana dengan pencahayaan terang dan fokus.",
          "Membiasakan etika izin sebelum memotret atau merekam teman."
        ],
        utama: "pengenalan dasar kamera/gawai, cara memegang stabil, dan perekaman objek sederhana",
        dasar: "bagian dasar kamera/gawai dan cara memegang stabil"
      },
      B: {
        tp: [
          "Memahami jenis bidikan dasar (close-up, medium, wide shot).",
          "Menyusun urutan cerita pendek (awal–isi–akhir) secara sederhana.",
          "Bekerja sama membagi peran dalam pengambilan gambar kelompok."
        ],
        utama: "jenis bidikan dasar (close-up, medium, wide shot) dan penyusunan urutan cerita pendek",
        dasar: "jenis bidikan dasar dan urutan cerita pendek sederhana"
      },
      C: {
        tp: [
          "Merancang naskah/storyboard singkat untuk video edukasi atau dokumenter.",
          "Mempraktikkan perekaman stabil, audio jelas, dan penyuntingan dasar.",
          "Menyajikan karya video kreatif secara bertanggung jawab dan beretika."
        ],
        utama: "perancangan naskah/storyboard, perekaman stabil dengan audio jelas, dan penyuntingan video dasar",
        dasar: "perancangan storyboard sederhana dan perekaman video stabil"
      }
    }
  }
];

export function findEkstraTpEntry(ekstraNama?: string): EkstraTpEntry | null {
  const lower = String(ekstraNama || "").toLowerCase().trim();
  if (!lower) return null;
  for (const entry of EKSTRA_TP_CATALOG) {
    if (entry.keywords.some(kw => lower.includes(kw))) {
      return entry;
    }
  }
  return null;
}

export function buildDefaultEkstraDescription(
  ekstraNama: string | undefined,
  kelas: string | undefined,
  predikat: string | undefined
): string {
  const normalizedPred = String(predikat || "Baik").trim().toLowerCase();
  const entry = findEkstraTpEntry(ekstraNama);

  // Fallback seragam bagi ekstrakurikuler yang tidak ada di dalam daftar TP SD
  if (!entry) {
    if (normalizedPred.includes("sangat baik") || normalizedPred === "a") {
      return "Berperan sangat aktif, giat berdiskusi kelompok, menunjukkan kedisiplinan dan tanggung jawab tinggi.";
    }
    if (normalizedPred.includes("cukup") || normalizedPred === "c") {
      return "Mengikuti kegiatan ekstra kurikuler secara cukup aktif, perlu peningkatan fokus.";
    }
    if (normalizedPred.includes("kurang") || normalizedPred === "d") {
      return "Kehadiran dan partisipasi dalam kegiatan ekskul masih kurang, perlu motivasi tambahan.";
    }
    return "Mengikuti pembimbingan ekskul secara disiplin, mampu mengemban tugas kelompok dengan baik.";
  }

  const rawFase = getFaseFromKelas(kelas || "I");
  const faseKey: "A" | "B" | "C" =
    rawFase === "Fondasi" ? "A" : rawFase === "A" || rawFase === "B" || rawFase === "C" ? rawFase : "C";
  const faseData = entry.fase[faseKey];
  const sikapPhrase =
    entry.attitudeTag === "sportif"
      ? "sportif"
      : entry.attitudeTag === "kreatif"
      ? "kreatif"
      : "bertanggung jawab";

  if (normalizedPred.includes("sangat baik") || normalizedPred === "a") {
    return `Menunjukkan penguasaan sangat baik pada ${faseData.utama}, serta konsisten bersikap disiplin, ${sikapPhrase}, dan aktif bekerja sama selama kegiatan.`;
  }
  if (normalizedPred.includes("cukup") || normalizedPred === "c") {
    return `Mulai mengenal ${faseData.dasar} dan masih memerlukan bimbingan rutin untuk meningkatkan kepercayaan diri, konsistensi, dan kemandirian latihan.`;
  }
  if (normalizedPred.includes("kurang") || normalizedPred === "d") {
    return `Mulai mengenal ${faseData.dasar} dan masih memerlukan pendampingan rutin untuk meningkatkan motivasi, kepercayaan diri, serta konsistensi kehadiran latihan.`;
  }
  return `Mampu mencapai ${faseData.utama} dengan baik, mengikuti tata tertib latihan, serta cukup aktif berpartisipasi dalam kelompok.`;
}
