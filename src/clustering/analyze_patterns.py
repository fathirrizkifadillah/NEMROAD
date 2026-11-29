"""Phase 5: Clustering & Damage Pattern Analysis for NEMROAD.

Upgrades implemented:
1. Controlled preprocessing ablation: Raw `StandardScaler` vs `log1p + StandardScaler`
   on right-skewed geometric features (`total_objects`, `mean_bbox_area_pct`, `total_damage_area_pct`, `mean_aspect_ratio`).
2. Selection of k in [2..8] using Elbow (Inertia), Silhouette, Calinski-Harabasz, Davies-Bouldin.
3. Multi-seed Stability Evaluation via pairwise Adjusted Rand Index (ARI) across 10 seeds.
4. Comparison baseline against DBSCAN (noise ratio + non-noise Silhouette).
5. Explicit Phase 6 inference contract (`predict_single_image_profile`) that routes 0-detection
   images to `"No Damage Detected"` instead of forcing them into a damage cluster.
6. Strictly empirical cluster characterization (NEVER automatically labeled as severity levels).
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from itertools import combinations
from pathlib import Path
from typing import Any, Dict, List, Tuple

import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.cluster import DBSCAN, KMeans
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import PCA
from sklearn.metrics import (
    adjusted_rand_score,
    calinski_harabasz_score,
    davies_bouldin_score,
    silhouette_score,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer, StandardScaler

RANDOM_SEED = 42
OFFICIAL_CLASSES = ["D00", "D10", "D20", "D40"]
SKEWED_FEATURES = [
    "total_objects",
    "mean_bbox_area_pct",
    "total_damage_area_pct",
    "mean_aspect_ratio",
]


def extract_image_features(
    boxes_df: pd.DataFrame, include_confidence: bool
) -> Tuple[pd.DataFrame, List[str]]:
    df = boxes_df.copy()
    if "bbox_area_pct" not in df.columns and "area_pct" in df.columns:
        df["bbox_area_pct"] = df["area_pct"]

    rows: List[Dict[str, Any]] = []
    for fname, grp in df.groupby("filename", sort=True):
        n_obj = len(grp)
        counts = {c: int((grp["class_name"] == c).sum()) for c in OFFICIAL_CLASSES}
        props = {f"prop_{c}": counts[c] / n_obj for c in OFFICIAL_CLASSES}
        rec: Dict[str, Any] = {
            "filename": fname,
            "country": str(grp["country"].iloc[0]) if "country" in grp.columns else "Unknown",
            "total_objects": n_obj,
            "class_diversity": int(grp["class_name"].nunique()),
            "mean_bbox_area_pct": float(grp["bbox_area_pct"].mean()),
            "total_damage_area_pct": float(grp["bbox_area_pct"].sum()),
            "mean_aspect_ratio": float(grp["aspect_ratio"].mean()),
            **{f"count_{c}": counts[c] for c in OFFICIAL_CLASSES},
            **props,
        }
        if include_confidence and "confidence" in grp.columns:
            rec["mean_confidence"] = float(grp["confidence"].mean())
        rows.append(rec)

    feat_df = pd.DataFrame(rows)
    feature_cols = [
        "total_objects",
        "class_diversity",
        "prop_D00",
        "prop_D10",
        "prop_D20",
        "prop_D40",
        "mean_bbox_area_pct",
        "total_damage_area_pct",
        "mean_aspect_ratio",
    ]
    if include_confidence and "mean_confidence" in feat_df.columns:
        feature_cols.append("mean_confidence")
    return feat_df, feature_cols


def build_preprocessor(feature_cols: List[str], use_log1p: bool) -> Pipeline:
    skewed_idx = [i for i, c in enumerate(feature_cols) if c in SKEWED_FEATURES]
    other_idx = [i for i, c in enumerate(feature_cols) if c not in SKEWED_FEATURES]
    if use_log1p and skewed_idx:
        ct = ColumnTransformer(
            transformers=[
                ("log_skewed", FunctionTransformer(np.log1p, validate=False), skewed_idx),
                ("passthrough", "passthrough", other_idx),
            ],
            remainder="drop",
        )
        return Pipeline([("transform", ct), ("scaler", StandardScaler())])
    return Pipeline([("scaler", StandardScaler())])


def describe_cluster_empirically(row: pd.Series) -> str:
    props = {c: float(row[f"prop_{c}"]) for c in OFFICIAL_CLASSES}
    dom_cls = max(props, key=props.get)
    dom_share = props[dom_cls]
    mean_objs = float(row["total_objects"])
    total_area = float(row["total_damage_area_pct"])

    if dom_share >= 0.70:
        c_desc = f"Dominan {dom_cls} ({dom_share * 100:.0f}%)"
    else:
        top2 = sorted(props.items(), key=lambda x: -x[1])[:2]
        c_desc = f"Campuran {top2[0][0]}/{top2[1][0]}"

    d_desc = "multi-objek" if mean_objs >= 2.5 else "objek sedikit"
    a_desc = "area luas" if total_area >= 12.0 else ("area sedang" if total_area >= 4.0 else "area kecil")
    return f"{c_desc} | {d_desc} | {a_desc}"


def compute_seed_stability_ari(X_scaled: np.ndarray, k: int, n_seeds: int = 10) -> Dict[str, float]:
    """Run KMeans across n_seeds random initializations and measure pairwise Adjusted Rand Index."""
    label_runs = []
    for s in range(n_seeds):
        km = KMeans(n_clusters=k, n_init=20, random_state=42 + s * 17)
        label_runs.append(km.fit_predict(X_scaled))
    aris = [float(adjusted_rand_score(a, b)) for a, b in combinations(label_runs, 2)]
    return {
        "n_seeds": n_seeds,
        "mean_pairwise_ari": round(float(np.mean(aris)), 4),
        "min_pairwise_ari": round(float(np.min(aris)), 4),
        "std_pairwise_ari": round(float(np.std(aris)), 4),
    }


def predict_single_image_profile(
    detections: List[Dict[str, Any]],
    bundle: Dict[str, Any],
) -> Dict[str, Any]:
    """Phase 6 FastAPI inference contract: safely handles 0-detection images without forcing KMeans."""
    if not detections:
        return {
            "status": "no_damage",
            "cluster_id": None,
            "cluster_label": "No Damage Detected",
            "pca_coords": None,
        }
    df = pd.DataFrame(detections)
    df["filename"] = "single_query"
    include_conf = "mean_confidence" in bundle["feature_cols"]
    feat_df, _ = extract_image_features(df, include_confidence=include_conf)
    X_q = feat_df[bundle["feature_cols"]].to_numpy(dtype=np.float64)
    cid = int(bundle["pipeline"].predict(X_q)[0])
    X_q_scaled = bundle["pipeline"].named_steps["preprocessor"].transform(X_q)
    pca_xy = bundle["pca"].transform(X_q_scaled)[0].tolist()
    return {
        "status": "clustered",
        "cluster_id": cid,
        "cluster_label": bundle["cluster_descriptions"].get(cid, f"Cluster {cid}"),
        "pca_coords": [round(float(pca_xy[0]), 4), round(float(pca_xy[1]), 4)],
        "features": feat_df[bundle["feature_cols"]].iloc[0].to_dict(),
    }


def run_clustering_analysis(
    project_root: Path,
    input_csv: Path,
    source_tag: str = "multicountry_gt_baseline",
    include_confidence: bool = False,
    k_min: int = 2,
    k_max: int = 8,
    forced_k: int | None = None,
) -> Dict[str, Any]:
    raw_df = pd.read_csv(input_csv)
    feat_df, feature_cols = extract_image_features(raw_df, include_confidence=include_confidence)
    X = feat_df[feature_cols].to_numpy(dtype=np.float64)

    # Controlled ablation: Raw StandardScaler vs log1p + StandardScaler across k=2..8
    ablation_rows = []
    scaled_variants = {}
    for variant_name, use_log in [("raw_standard", False), ("log1p_standard", True)]:
        prep = build_preprocessor(feature_cols, use_log1p=use_log)
        Xs = prep.fit_transform(X)
        scaled_variants[variant_name] = (prep, Xs)
        for k in range(k_min, k_max + 1):
            km = KMeans(n_clusters=k, n_init=20, random_state=RANDOM_SEED)
            lbs = km.fit_predict(Xs)
            ablation_rows.append(
                {
                    "preprocessing": variant_name,
                    "k": k,
                    "inertia": round(float(km.inertia_), 2),
                    "silhouette_score": round(float(silhouette_score(Xs, lbs)), 4),
                    "calinski_harabasz": round(float(calinski_harabasz_score(Xs, lbs)), 2),
                    "davies_bouldin": round(float(davies_bouldin_score(Xs, lbs)), 4),
                }
            )

    ablation_df = pd.DataFrame(ablation_rows)

    # Pick winning preprocessing by best mean Silhouette over k=4..6 (interpretable range)
    mid_scores = ablation_df[ablation_df["k"].between(4, 6)].groupby("preprocessing")["silhouette_score"].mean()
    best_prep_name = str(mid_scores.idxmax())
    use_log_winner = best_prep_name == "log1p_standard"
    _, X_scaled = scaled_variants[best_prep_name]
    sweep_df = ablation_df[ablation_df["preprocessing"] == best_prep_name].copy().reset_index(drop=True)

    if forced_k is not None:
        best_k = int(forced_k)
        sel_note = f"Selected k={best_k} (explicit/domain-grounded with {best_prep_name})"
    else:
        # Prefer best silhouette in interpretable k=4..6 if within 0.02 of global max
        global_best = sweep_df.loc[sweep_df["silhouette_score"].idxmax()]
        mid_df = sweep_df[sweep_df["k"].between(4, 6)]
        mid_best = mid_df.loc[mid_df["silhouette_score"].idxmax()]
        if float(global_best["silhouette_score"]) - float(mid_best["silhouette_score"]) <= 0.02:
            best_k = int(mid_best["k"])
            sel_note = (
                f"Selected k={best_k} ({best_prep_name}, Silhouette={mid_best['silhouette_score']:.4f}, "
                f"DB={mid_best['davies_bouldin']:.4f})"
            )
        else:
            best_k = int(global_best["k"])
            sel_note = f"Selected k={best_k} by global max Silhouette ({global_best['silhouette_score']:.4f})"

    final_pipeline = Pipeline(
        [
            ("preprocessor", build_preprocessor(feature_cols, use_log1p=use_log_winner)),
            ("kmeans", KMeans(n_clusters=best_k, n_init=20, random_state=RANDOM_SEED)),
        ]
    )
    cluster_labels = final_pipeline.fit_predict(X)
    feat_df["cluster_id"] = cluster_labels

    # Multi-seed stability check (ARI across 10 seeds)
    ari_stability = compute_seed_stability_ari(X_scaled, k=best_k, n_seeds=10)

    # DBSCAN comparison baseline
    dbscan_rows = []
    for eps in [0.8, 1.2, 1.6, 2.0]:
        dlbs = DBSCAN(eps=eps, min_samples=10).fit_predict(X_scaled)
        uniq = sorted(set(dlbs) - {-1})
        sil_nn = (
            round(float(silhouette_score(X_scaled[dlbs != -1], dlbs[dlbs != -1])), 4)
            if len(uniq) >= 2
            else None
        )
        dbscan_rows.append(
            {
                "eps": eps,
                "min_samples": 10,
                "n_clusters": len(uniq),
                "noise_ratio": round(float((dlbs == -1).mean()), 4),
                "silhouette_non_noise": sil_nn,
            }
        )

    # Empirical cluster profiles
    profile_df = feat_df.groupby("cluster_id")[feature_cols].mean().round(4).reset_index()
    counts = feat_df["cluster_id"].value_counts().sort_index()
    profile_df.insert(1, "n_images", profile_df["cluster_id"].map(counts))
    profile_df.insert(2, "share_pct", (profile_df["n_images"] / len(feat_df) * 100.0).round(2))
    profile_df["empirical_profile"] = profile_df.apply(describe_cluster_empirically, axis=1)
    desc_map = dict(zip(profile_df["cluster_id"], profile_df["empirical_profile"]))
    feat_df["empirical_profile"] = feat_df["cluster_id"].map(desc_map)

    # PCA 2D
    pca = PCA(n_components=2, random_state=RANDOM_SEED)
    X_pca = pca.fit_transform(X_scaled)
    feat_df["pca_1"], feat_df["pca_2"] = X_pca[:, 0], X_pca[:, 1]
    evr = [round(float(v), 4) for v in pca.explained_variance_ratio_]

    metrics_dir = project_root / "reports" / "metrics"
    figures_dir = project_root / "reports" / "figures"
    ckpt_dir = project_root / "models" / "checkpoints"
    export_dir = project_root / "models" / "export_phase6"
    for d in [metrics_dir, figures_dir, ckpt_dir, export_dir]:
        d.mkdir(parents=True, exist_ok=True)

    bundle = {
        "project": "NEMROAD",
        "pipeline": final_pipeline,
        "pca": pca,
        "feature_cols": feature_cols,
        "preprocessing_variant": best_prep_name,
        "cluster_descriptions": desc_map,
        "zero_detection_label": "No Damage Detected",
        "source_tag": source_tag,
    }
    model_path = ckpt_dir / f"kmeans_pipeline_{source_tag}.joblib"
    joblib.dump(bundle, model_path)
    joblib.dump(bundle, export_dir / "kmeans_pipeline.joblib")

    # Self-test zero-detection contract
    zero_test = predict_single_image_profile([], bundle)
    assert zero_test["cluster_label"] == "No Damage Detected"

    ablation_df.to_csv(metrics_dir / f"phase5_preprocessing_ablation_{source_tag}.csv", index=False)
    profile_df.to_csv(metrics_dir / f"phase5_cluster_profiles_{source_tag}.csv", index=False)
    feat_df.to_csv(metrics_dir / f"phase5_cluster_assignments_{source_tag}.csv", index=False)

    # Plots
    sns.set_theme(style="whitegrid")
    plt.rcParams["savefig.dpi"] = 300

    fig, axes = plt.subplots(1, 2, figsize=(13, 4.5))
    for vname, style in [("raw_standard", "--"), ("log1p_standard", "-")]:
        sub = ablation_df[ablation_df["preprocessing"] == vname]
        axes[0].plot(sub["k"], sub["inertia"], marker="o", linestyle=style, label=vname)
        axes[1].plot(sub["k"], sub["silhouette_score"], marker="s", linestyle=style, label=vname)
    axes[0].axvline(best_k, color="#E15759", linestyle=":", label=f"Selected k={best_k}")
    axes[1].axvline(best_k, color="#E15759", linestyle=":", label=f"Selected k={best_k}")
    axes[0].set_title("Elbow Method (Raw vs log1p + StandardScaler)")
    axes[0].set_xlabel("Jumlah Cluster (k)")
    axes[0].set_ylabel("Inertia")
    axes[0].legend()
    axes[1].set_title("Silhouette Score (Raw vs log1p + StandardScaler)")
    axes[1].set_xlabel("Jumlah Cluster (k)")
    axes[1].set_ylabel("Silhouette Score")
    axes[1].legend()
    plt.tight_layout()
    plt.savefig(figures_dir / f"phase5_elbow_silhouette_{source_tag}.png", bbox_inches="tight")
    plt.close(fig)

    fig, ax = plt.subplots(figsize=(9.8, 6.2))
    palette = sns.color_palette("tab10", n_colors=best_k)
    for cid in sorted(feat_df["cluster_id"].unique()):
        sub = feat_df[feat_df["cluster_id"] == cid]
        ax.scatter(
            sub["pca_1"],
            sub["pca_2"],
            s=22,
            alpha=0.6,
            color=palette[cid],
            label=f"C{cid} (n={len(sub)}): {desc_map[cid]}",
        )
    ax.set_title(
        f"NEMROAD — Cluster K-Means (k={best_k}, {best_prep_name}) pada Ruang PCA 2D\n"
        f"Explained Variance: PC1={evr[0]*100:.1f}%, PC2={evr[1]*100:.1f}% (Total={sum(evr)*100:.1f}%) | ARI Stability={ari_stability['mean_pairwise_ari']:.4f}"
    )
    ax.set_xlabel(f"PC1 ({evr[0]*100:.1f}% variance)")
    ax.set_ylabel(f"PC2 ({evr[1]*100:.1f}% variance)")
    ax.legend(loc="best", fontsize=8, framealpha=0.9)
    plt.tight_layout()
    plt.savefig(figures_dir / f"phase5_pca_clusters_{source_tag}.png", bbox_inches="tight")
    plt.close(fig)

    # Heatmap on original feature order standardized for clean interpretability
    z_orig = pd.DataFrame(StandardScaler().fit_transform(X), columns=feature_cols)
    z_orig["cluster_id"] = cluster_labels
    fig, ax = plt.subplots(figsize=(10.8, 4.8))
    sns.heatmap(z_orig.groupby("cluster_id").mean(), annot=True, fmt=".2f", cmap="RdBu_r", center=0.0, ax=ax)
    ax.set_title(f"NEMROAD — Profil Z-Score Rata-Rata Fitur per Cluster ({source_tag})")
    ax.set_xlabel("Fitur Agregat Kerusakan")
    ax.set_ylabel("Cluster ID")
    plt.tight_layout()
    plt.savefig(figures_dir / f"phase5_cluster_profile_heatmap_{source_tag}.png", bbox_inches="tight")
    plt.close(fig)

    sel_metrics = sweep_df[sweep_df["k"] == best_k].iloc[0].to_dict()
    summary = {
        "project": "NEMROAD",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "source_tag": source_tag,
        "input_csv": str(input_csv),
        "n_images_clustered": len(feat_df),
        "feature_columns": feature_cols,
        "selected_preprocessing": best_prep_name,
        "selected_k": best_k,
        "selection_note": sel_note,
        "selected_kmeans_metrics": sel_metrics,
        "seed_stability_ari": ari_stability,
        "preprocessing_ablation_mean_sil_k4_6": {k: round(float(v), 4) for k, v in mid_scores.items()},
        "dbscan_comparison": dbscan_rows,
        "pca_explained_variance_ratio": evr,
        "pca_cumulative_variance_2d": round(float(sum(evr)), 4),
        "cluster_profiles": profile_df.to_dict(orient="records"),
        "zero_detection_contract_verified": zero_test,
        "saved_pipeline": str(model_path),
        "interpretation_disclaimer": (
            "Cluster merepresentasikan pengelompokan kemiripan karakteristik fitur kerusakan "
            "(jumlah objek, proporsi kelas, luas area, rasio aspek), BUKAN tingkat keparahan teknis."
        ),
    }
    summary_path = metrics_dir / f"phase5_clustering_summary_{source_tag}.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"[NEMROAD Phase 5] Complete ({source_tag}, {best_prep_name}, k={best_k}, ARI={ari_stability['mean_pairwise_ari']})")
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run NEMROAD Phase 5 clustering analysis.")
    parser.add_argument("--input-csv", type=Path, required=True)
    parser.add_argument("--source-tag", type=str, default="multicountry_gt_baseline")
    parser.add_argument("--include-confidence", action="store_true")
    parser.add_argument("--k", type=int, default=None)
    args = parser.parse_args()
    run_clustering_analysis(
        Path(__file__).resolve().parents[2],
        args.input_csv,
        source_tag=args.source_tag,
        include_confidence=args.include_confidence,
        forced_k=args.k,
    )
