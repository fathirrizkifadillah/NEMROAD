import type { ClusterProfileSpec, DamageClassCode } from "@/types/nemroad";

export interface DamageClassMeta {
  code: DamageClassCode;
  label: string;
  shortLabel: string;
  description: string;
  colorHex: string;
  badgeStyle: {
    borderColor: string;
    color: string;
    backgroundColor: string;
  };
}

export const DAMAGE_CLASSES: Record<DamageClassCode, DamageClassMeta> = {
  D00: {
    code: "D00",
    label: "Longitudinal Crack",
    shortLabel: "Retak Memanjang",
    description: "Retakan searah jalur lalu lintas atau sumbu memanjang perkerasan jalan.",
    colorHex: "#2563EB",
    badgeStyle: {
      borderColor: "rgba(37, 99, 235, 0.35)",
      color: "#1D4ED8",
      backgroundColor: "rgba(37, 99, 235, 0.08)",
    },
  },
  D10: {
    code: "D10",
    label: "Transverse Crack",
    shortLabel: "Retak Melintang",
    description: "Retakan melintang yang memotong lebar lajur permukaan aspal.",
    colorHex: "#0D9488",
    badgeStyle: {
      borderColor: "rgba(13, 148, 136, 0.35)",
      color: "#0F766E",
      backgroundColor: "rgba(13, 148, 136, 0.08)",
    },
  },
  D20: {
    code: "D20",
    label: "Alligator Crack",
    shortLabel: "Retak Buaya",
    description: "Pola retakan saling terhubung membentuk blok menyerupai sisik kulit buaya.",
    colorHex: "#EA580C",
    badgeStyle: {
      borderColor: "rgba(234, 88, 12, 0.35)",
      color: "#C2410C",
      backgroundColor: "rgba(234, 88, 12, 0.08)",
    },
  },
  D40: {
    code: "D40",
    label: "Pothole",
    shortLabel: "Lubang Jalan",
    description: "Cekungan atau rongga terlokalisasi akibat lepasnya material perkerasan jalan.",
    colorHex: "#DC2626",
    badgeStyle: {
      borderColor: "rgba(220, 38, 38, 0.35)",
      color: "#B91C1C",
      backgroundColor: "rgba(220, 38, 38, 0.08)",
    },
  },
};

export const DAMAGE_CLASS_LIST: DamageClassMeta[] = [
  DAMAGE_CLASSES.D00,
  DAMAGE_CLASSES.D10,
  DAMAGE_CLASSES.D20,
  DAMAGE_CLASSES.D40,
];

export const SYSTEM_DISCLAIMER =
  "NEMROAD adalah prototipe pendukung dokumentasi dan analisis awal kerusakan jalan berbasis citra. Hasil deteksi, confidence score, maupun kelompok cluster tidak menggantikan inspeksi teknik sipil resmi, pengukuran dimensi fisik terkalibrasi, ataupun keputusan keselamatan jalan.";

export const CLUSTERING_DISCLAIMER =
  "Label cluster merepresentasikan pengelompokan empiris kemiripan fitur (jumlah objek, proporsi kelas, luas area relatif, rasio aspek), bukan tingkat keparahan teknis tanpa validasi independen.";

/**
 * Verified dataset & preparation facts exported directly from NEMROAD Phase 1, 1B, and 2 runs
 * (eda_summary.json & phase2_summary.json).
 */
export const VERIFIED_DATASET_FACTS = {
  source: "RDD2022 (CRDDC 2022) — Multi-Country Subset",
  doi: "10.6084/m9.figshare.21431547.v1",
  randomSeed: 42,
  rawTotalImages: 12512,
  quarantinedImages: 1279,
  activeYoloImages: 7944,
  activeOfficialBoxes: 11741,
  d10Multiplier: 22.16,
  countries: [
    {
      country: "India",
      trainImagesRaw: 7706,
      officialOnly: 2729,
      empty: 3921,
      quarantined: 1056,
      D00: 1419,
      D10: 63,
      D20: 1635,
      D40: 2956,
      totalBoxes: 6073,
    },
    {
      country: "China_MotorBike",
      trainImagesRaw: 1977,
      officialOnly: 1754,
      empty: 0,
      quarantined: 223,
      D00: 2394,
      D10: 934,
      D20: 488,
      D40: 107,
      totalBoxes: 3923,
    },
    {
      country: "Czech",
      trainImagesRaw: 2829,
      officialOnly: 1072,
      empty: 1757,
      quarantined: 0,
      D00: 988,
      D10: 399,
      D20: 161,
      D40: 197,
      totalBoxes: 1745,
    },
  ],
  splits: [
    {
      split: "Train",
      images: 4574,
      officialOnly: 3888,
      emptyNeg: 686,
      negPct: 15.0,
      totalBoxes: 8254,
      D00: 3373,
      D10: 981,
      D20: 1623,
      D40: 2277,
    },
    {
      split: "Validation",
      images: 1685,
      officialOnly: 834,
      emptyNeg: 851,
      negPct: 50.5,
      totalBoxes: 1753,
      D00: 720,
      D10: 207,
      D20: 327,
      D40: 499,
    },
    {
      split: "Test (Holdout)",
      images: 1685,
      officialOnly: 833,
      emptyNeg: 852,
      negPct: 50.56,
      totalBoxes: 1734,
      D00: 708,
      D10: 208,
      D20: 334,
      D40: 484,
    },
  ],
};

/**
 * Verified Phase 5 Multi-Country Ground-Truth Baseline Clustering results
 * (phase5_clustering_summary_multicountry_gt_baseline.json).
 */
export const VERIFIED_CLUSTERING_BASELINE = {
  sourceTag: "multicountry_gt_baseline",
  statusNote:
    "Baseline aktual pada 5.555 gambar official-only multi-country; akan diperbarui otomatis ke cluster prediksi YOLO test set setelah Phase 3–5 Colab GPU selesai.",
  nImagesClustered: 5555,
  selectedPreprocessing: "raw_standard" as const,
  ablationComparison: {
    rawStandardMeanSilK4to6: 0.4232,
    log1pStandardMeanSilK4to6: 0.3783,
  },
  selectedK: 6,
  metrics: {
    silhouetteScore: 0.4569,
    calinskiHarabasz: 2375.82,
    daviesBouldin: 0.9418,
    ari10SeedMean: 1.0,
    dbscanEps16Clusters: 6,
    dbscanEps16NoisePct: 0.43,
  },
  pcaExplainedVariance: {
    pc1Pct: 25.12,
    pc2Pct: 22.64,
    totalPct: 47.76,
  },
  profiles: [
    {
      clusterId: 0,
      nImages: 753,
      sharePct: 13.56,
      empiricalProfile: "Dominan D20 (100%) | objek sedikit | area luas",
      meanObjects: 1.16,
      totalAreaPct: 12.53,
      meanAspectRatio: 2.11,
      propD00: 0,
      propD10: 0,
      propD20: 1.0,
      propD40: 0,
    },
    {
      clusterId: 1,
      nImages: 1540,
      sharePct: 27.72,
      empiricalProfile: "Campuran D00/D40/D20 | multi-objek | area luas",
      meanObjects: 3.43,
      totalAreaPct: 15.6,
      meanAspectRatio: 1.88,
      propD00: 0.365,
      propD10: 0.107,
      propD20: 0.248,
      propD40: 0.281,
    },
    {
      clusterId: 2,
      nImages: 1626,
      sharePct: 29.27,
      empiricalProfile: "Dominan D00 (100%) | objek sedikit | vertikal memanjang",
      meanObjects: 1.57,
      totalAreaPct: 8.09,
      meanAspectRatio: 0.68,
      propD00: 1.0,
      propD10: 0,
      propD20: 0,
      propD40: 0,
    },
    {
      clusterId: 3,
      nImages: 579,
      sharePct: 10.42,
      empiricalProfile: "Dominan D10 (85%) | objek sedikit | melintang lebar",
      meanObjects: 1.76,
      totalAreaPct: 9.17,
      meanAspectRatio: 6.16,
      propD00: 0.122,
      propD10: 0.853,
      propD20: 0.018,
      propD40: 0.008,
    },
    {
      clusterId: 4,
      nImages: 262,
      sharePct: 4.72,
      empiricalProfile: "Campuran D20/D00 | area sangat luas (close-up)",
      meanObjects: 1.74,
      totalAreaPct: 55.36,
      meanAspectRatio: 1.36,
      propD00: 0.299,
      propD10: 0.013,
      propD20: 0.677,
      propD40: 0.011,
    },
    {
      clusterId: 5,
      nImages: 795,
      sharePct: 14.31,
      empiricalProfile: "Dominan D40 (100%) | objek sedikit | area sedang",
      meanObjects: 1.94,
      totalAreaPct: 5.68,
      meanAspectRatio: 1.85,
      propD00: 0,
      propD10: 0,
      propD20: 0,
      propD40: 1.0,
    },
  ] satisfies ClusterProfileSpec[],
};
