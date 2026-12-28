'use strict';

const CACHE_NAME = 'dla-milspec-finder-d739cb98';
const CORE_ASSETS = [
  './',
  './index.html',
  './DLA%20MilSpec%20Finder.html',
  './manifest.json',
  './DLA%20MilSpec%20Finder_files/catalog-data.js',
  './DLA%20MilSpec%20Finder_files/catalog-utils.js',
  './DLA%20MilSpec%20Finder_files/engineering-tools.js',
  './DLA%20MilSpec%20Finder_files/finder-guides-ui.js',
  './DLA%20MilSpec%20Finder_files/finder-packages-3d.js',
  './DLA%20MilSpec%20Finder_files/finder-saved-ui.js',
  './DLA%20MilSpec%20Finder_files/finder-search-ui.js',
  './DLA%20MilSpec%20Finder_files/finder-tools-ui.js',
  './DLA%20MilSpec%20Finder_files/finder.css',
  './DLA%20MilSpec%20Finder_files/finder.js',
  './DLA%20MilSpec%20Finder_files/icon.svg',
  './DLA%20MilSpec%20Finder_files/jedec-catalog-data.js',
  './DLA%20MilSpec%20Finder_files/nasa-catalog-data.js',
  './DLA%20MilSpec%20Finder_files/pin-decoder.js',
  './DLA%20MilSpec%20Finder_files/reference-data.js',
  './DLA%20MilSpec%20Finder_files/site-shell.css',
  './DLA%20MilSpec%20Finder_files/site-shell.js',
  './DLA%20MilSpec%20Finder_files/storage.js',
  './DLA%20MilSpec%20Finder_files/test-methods-data.js'
];
const OPTIONAL_APP_ASSETS = [
  './ce-quiz.html',
  './lessons-learned.html',
  './precap-3d-sim.html',
  './wirebond-3d-lab.html',
  './xray-3d-lab.html',
  './csam-3d-lab.html',
  './current-density-3d-lab.html',
  './DLA%20MilSpec%20Finder_files/bom-validator.js',
  './DLA%20MilSpec%20Finder_files/cap-bom-ui.js',
  './DLA%20MilSpec%20Finder_files/cap-bom.js',
  './DLA%20MilSpec%20Finder_files/cap-data.js',
  './DLA%20MilSpec%20Finder_files/cap-datasheet.js',
  './DLA%20MilSpec%20Finder_files/cap-decoupling.js',
  './DLA%20MilSpec%20Finder_files/cap-pdn-ui.js',
  './DLA%20MilSpec%20Finder_files/ce-quiz-data.js',
  './DLA%20MilSpec%20Finder_files/ce-quiz-engine.js',
  './DLA%20MilSpec%20Finder_files/ce-quiz.css',
  './DLA%20MilSpec%20Finder_files/csam-3d-data.js',
  './DLA%20MilSpec%20Finder_files/csam-3d-engine.js',
  './DLA%20MilSpec%20Finder_files/csam-3d-lab.css',
  './DLA%20MilSpec%20Finder_files/current-density-3d-data.js',
  './DLA%20MilSpec%20Finder_files/current-density-3d-engine.js',
  './DLA%20MilSpec%20Finder_files/current-density-3d-lab.css',
  './DLA%20MilSpec%20Finder_files/current-density-3d-solver.js',
  './DLA%20MilSpec%20Finder_files/current-density-3d-webgl.js',
  './DLA%20MilSpec%20Finder_files/current-density-3d-worker.js',
  './DLA%20MilSpec%20Finder_files/dpa-metal-calc.js',
  './DLA%20MilSpec%20Finder_files/esd-sim.js',
  './DLA%20MilSpec%20Finder_files/fa-diagnostics.js',
  './DLA%20MilSpec%20Finder_files/fa-workbench.js',
  './DLA%20MilSpec%20Finder_files/finder-workbenches.css',
  './DLA%20MilSpec%20Finder_files/ipc6012-calc.js',
  './DLA%20MilSpec%20Finder_files/lab-3d-common.js',
  './DLA%20MilSpec%20Finder_files/lessons-export.js',
  './DLA%20MilSpec%20Finder_files/lessons-extractors.js',
  './DLA%20MilSpec%20Finder_files/lessons-learned.css',
  './DLA%20MilSpec%20Finder_files/lessons-learned.js',
  './DLA%20MilSpec%20Finder_files/lessons-sync.js',
  './DLA%20MilSpec%20Finder_files/lessons-ui-batch.js',
  './DLA%20MilSpec%20Finder_files/lessons-ui-modals.js',
  './DLA%20MilSpec%20Finder_files/mlcc-designer.js',
  './DLA%20MilSpec%20Finder_files/msl-bake-calc.js',
  './DLA%20MilSpec%20Finder_files/pdf-report.js',
  './DLA%20MilSpec%20Finder_files/precap-3d-bonds.js',
  './DLA%20MilSpec%20Finder_files/precap-3d-data.js',
  './DLA%20MilSpec%20Finder_files/precap-3d-defects.js',
  './DLA%20MilSpec%20Finder_files/precap-3d-engine.js',
  './DLA%20MilSpec%20Finder_files/precap-3d-renderer.js',
  './DLA%20MilSpec%20Finder_files/precap-3d-sim.css',
  './DLA%20MilSpec%20Finder_files/precap-3d-textures.js',
  './DLA%20MilSpec%20Finder_files/precap-3d-webgl-vendor.js',
  './DLA%20MilSpec%20Finder_files/precap-3d-webgl.js',
  './DLA%20MilSpec%20Finder_files/precap-fundamentals-data.js',
  './DLA%20MilSpec%20Finder_files/precap-fundamentals-ui.js',
  './DLA%20MilSpec%20Finder_files/precap-fundamentals.css',
  './DLA%20MilSpec%20Finder_files/precap-inspector-data.js',
  './DLA%20MilSpec%20Finder_files/precap-inspector.js',
  './DLA%20MilSpec%20Finder_files/qpl-supply-risk.js',
  './DLA%20MilSpec%20Finder_files/radiation-tracker.js',
  './DLA%20MilSpec%20Finder_files/res-advanced.js',
  './DLA%20MilSpec%20Finder_files/res-datasheet.js',
  './DLA%20MilSpec%20Finder_files/res55342-calc.js',
  './DLA%20MilSpec%20Finder_files/review-dossier.js',
  './DLA%20MilSpec%20Finder_files/thermal-calc.js',
  './DLA%20MilSpec%20Finder_files/upscreening-builder.js',
  './DLA%20MilSpec%20Finder_files/wirebond-3d-data.js',
  './DLA%20MilSpec%20Finder_files/wirebond-3d-engine.js',
  './DLA%20MilSpec%20Finder_files/wirebond-3d-lab.css',
  './DLA%20MilSpec%20Finder_files/wirebond-calc.js',
  './DLA%20MilSpec%20Finder_files/xray-3d-data.js',
  './DLA%20MilSpec%20Finder_files/xray-3d-engine.js',
  './DLA%20MilSpec%20Finder_files/xray-3d-lab.css',
  './data/lessons_catalog.js',
  './ecad-cross-probe/index.html',
  './ecad-cross-probe/assets/ecad-studio.js',
  './pcb-3d-viewer/index.html',
  './pcb-3d-viewer/assets/AboutModal-9rIH-oAU.js',
  './pcb-3d-viewer/assets/AboutModal-BYNbfEUw.js',
  './pcb-3d-viewer/assets/AnnotationsPanel-0qyf0ML3.js',
  './pcb-3d-viewer/assets/AnnotationsPanel-BpXFwhgH.js',
  './pcb-3d-viewer/assets/AppearancePanel-BzWHgHfx.js',
  './pcb-3d-viewer/assets/AppearancePanel-CYuOlZ2l.js',
  './pcb-3d-viewer/assets/AssemblyGuidePanel-Cu2H6cSX.js',
  './pcb-3d-viewer/assets/AssemblyGuidePanel-Ony18ovI.js',
  './pcb-3d-viewer/assets/boardDiffEngine-Cgb0Dtll.js',
  './pcb-3d-viewer/assets/boardDiffEngine-UYiSEIBK.js',
  './pcb-3d-viewer/assets/BoardDiffPanel-BrW_VCtf.js',
  './pcb-3d-viewer/assets/BoardDiffPanel-sLpvs4uA.js',
  './pcb-3d-viewer/assets/boardParse.worker-BDSWVUTh.js',
  './pcb-3d-viewer/assets/BoardStatsPanel-BMRzMl81.js',
  './pcb-3d-viewer/assets/BoardStatsPanel-BsmyLpOv.js',
  './pcb-3d-viewer/assets/boardui_wasm_bg-Cy4pIN6e.wasm',
  './pcb-3d-viewer/assets/boardui-CxxYE_Ml.js',
  './pcb-3d-viewer/assets/bomExport-BYbsUnhQ.js',
  './pcb-3d-viewer/assets/bomExport-DFwqJsbq.js',
  './pcb-3d-viewer/assets/bomExtractor-4lLJdxkY.js',
  './pcb-3d-viewer/assets/bomExtractor-D7AzGjHz.js',
  './pcb-3d-viewer/assets/bvh.worker-egBBnQje.js',
  './pcb-3d-viewer/assets/CommandPalette-18RiO1-c.js',
  './pcb-3d-viewer/assets/CommandPalette-roheJFox.js',
  './pcb-3d-viewer/assets/ComponentContextMenu-BJYrVREm.js',
  './pcb-3d-viewer/assets/ComponentContextMenu-HO1gF6-p.js',
  './pcb-3d-viewer/assets/ConformancePanel-C64zY6TH.js',
  './pcb-3d-viewer/assets/ConformancePanel-CxOg_azT.js',
  './pcb-3d-viewer/assets/connectivity.worker-JnGi8zgU.js',
  './pcb-3d-viewer/assets/ConnectivityPanel-CnYp-efL.js',
  './pcb-3d-viewer/assets/ConnectivityPanel-D0KdHRc4.js',
  './pcb-3d-viewer/assets/CopperIslandOverlay-DupkPG1M.js',
  './pcb-3d-viewer/assets/CopperIslandOverlay-JuP95QdX.js',
  './pcb-3d-viewer/assets/diff.worker-CJ3Vjweu.js',
  './pcb-3d-viewer/assets/dist-CUdKZ9p6.js',
  './pcb-3d-viewer/assets/drc.worker-Btbmu1vF.js',
  './pcb-3d-viewer/assets/drc.worker-DDW8Xgfz.js',
  './pcb-3d-viewer/assets/drcEngine-Bh7V_FTK.js',
  './pcb-3d-viewer/assets/drcEngine-DY-QgZEx.js',
  './pcb-3d-viewer/assets/DrcPanel-9N7QwiSS.js',
  './pcb-3d-viewer/assets/DrcPanel-DIbyzKFu.js',
  './pcb-3d-viewer/assets/DrcWidgets-BJQuUiol.js',
  './pcb-3d-viewer/assets/fastStep.worker-9VoelNAo.js',
  './pcb-3d-viewer/assets/FeaturesPanel-CF1CEFWA.js',
  './pcb-3d-viewer/assets/FeaturesPanel-Cr2Qlpgn.js',
  './pcb-3d-viewer/assets/icons-jS2zYHQF.js',
  './pcb-3d-viewer/assets/importTransaction-7qi4F3BM.js',
  './pcb-3d-viewer/assets/index-B3rAuVdN.js',
  './pcb-3d-viewer/assets/index-CYAoXjcX.css',
  './pcb-3d-viewer/assets/index-DcbNHIB_.js',
  './pcb-3d-viewer/assets/LayerVisibilityPanel-p8Pm5_tO.js',
  './pcb-3d-viewer/assets/MeasurePanel-CyA8yw6Q.js',
  './pcb-3d-viewer/assets/MeasurePanel-DSATre0x.js',
  './pcb-3d-viewer/assets/model-engine-Cum9W4kV.js',
  './pcb-3d-viewer/assets/MultiNetPanel-CDPM3_bG.js',
  './pcb-3d-viewer/assets/MultiNetPanel-DqZHTtfN.js',
  './pcb-3d-viewer/assets/occt-import-js-BhHfLpto.wasm',
  './pcb-3d-viewer/assets/PerformancePanel-C0LLJ79N.js',
  './pcb-3d-viewer/assets/PerformancePanel-DqkzWkQs.js',
  './pcb-3d-viewer/assets/PresentationTabView-Bn3wZsnr.js',
  './pcb-3d-viewer/assets/PresentationTabView-Csnag-Pi.js',
  './pcb-3d-viewer/assets/procedural.worker-W2fdM7H_.js',
  './pcb-3d-viewer/assets/react-vendor-pcoHEaBX.js',
  './pcb-3d-viewer/assets/read-excel-file-OdRJvFRG.js',
  './pcb-3d-viewer/assets/review-BynxA1Ou.js',
  './pcb-3d-viewer/assets/review-j-LsSCBy.js',
  './pcb-3d-viewer/assets/ReviewTabView-BLlyl6qn.js',
  './pcb-3d-viewer/assets/ReviewTabView-Bvvb4_zS.js',
  './pcb-3d-viewer/assets/ReworkPanel-D3gOiSRE.js',
  './pcb-3d-viewer/assets/ReworkPanel-DI6TnaLw.js',
  './pcb-3d-viewer/assets/ReworkWidgets--gv6SPfz.js',
  './pcb-3d-viewer/assets/RuntimeModelsPanel-B20d_glw.js',
  './pcb-3d-viewer/assets/RuntimeModelsPanel-BKsclgme.js',
  './pcb-3d-viewer/assets/SectionPanel-D3vB84x1.js',
  './pcb-3d-viewer/assets/SectionPanel-DPlP36cg.js',
  './pcb-3d-viewer/assets/SignalCrossingWidgets-BRg6TG5X.js',
  './pcb-3d-viewer/assets/SignalPathPanel-BDbyujMb.js',
  './pcb-3d-viewer/assets/SignalPathPanel-BQMqKN21.js',
  './pcb-3d-viewer/assets/signals.worker-Z8gJSVE3.js',
  './pcb-3d-viewer/assets/SplitCompareOverlay-CW1t3Jak.js',
  './pcb-3d-viewer/assets/StackupCrossSection-BKWHujoE.js',
  './pcb-3d-viewer/assets/StackupCrossSection-NBVNHXyT.js',
  './pcb-3d-viewer/assets/three-CuIXjIg-.js',
  './pcb-3d-viewer/assets/WarningsDebugPanel-CcNG-gbX.js',
  './pcb-3d-viewer/assets/WarningsDebugPanel-CNq96Rao.js',
  './pcb-3d-viewer/assets/worker-C80K4ONs.js',
  './pcb-3d-viewer/samples/altium-ldo-pcb/LDO-PCB.cvg',
  './pcb-3d-viewer/samples/hand-written/minimal-2layer/minimal-2layer.xml',
  './pcb-3d-viewer/samples/hand-written/user-models/models.json',
  './pcb-3d-viewer/samples/hand-written/user-models/r0603.gltf',
  './pcb-3d-viewer/samples/hand-written/user-models/user-models.xml',
  './pcb-3d-viewer/samples/kicad-blind-buried-vias/blind-buried-vias.xml',
  './pcb-3d-viewer/samples/kicad-miao/miao.xml'
];
const IMAGE_ASSETS = [
  './assets/as5553_pf_blacktop_visual.svg',
  './assets/as5553_pf_decap_die.svg',
  './assets/as5553_pf_xrf_xray.svg',
  './assets/dpa_artifacts_vs_defects.jpg',
  './assets/dpa_fib_cross_section.jpg',
  './assets/dpa_metal_step_coverage.jpg',
  './assets/dpa_step_types_anatomy.jpg',
  './assets/esd_pf_epa_workstation.svg',
  './assets/esd_pf_gate_oxide_damage.svg',
  './assets/esd_pf_hbm_cdm_waveforms.svg',
  './assets/esd_pf_qual_tlp_window.svg',
  './assets/ipc6012_ist_thermal_cycle.jpg',
  './assets/ipc6012_microsection_defects.jpg',
  './assets/ipc6012_panel_coupons.jpg',
  './assets/ipc6012_pf_annular_ring.jpg',
  './assets/ipc6012_pf_enig_blackpad.jpg',
  './assets/ipc6012_pf_icd_smear.jpg',
  './assets/ipc6012_pf_microvia_wrap.jpg',
  './assets/ipc6012_pf_pth_plating.jpg',
  './assets/ipc6012_pf_wicking_delam.jpg',
  './assets/jstd001_pf_bga_conformal.jpg',
  './assets/jstd001_pf_gold_embrittlement.jpg',
  './assets/jstd001_pf_gullwing_fillet.jpg',
  './assets/jstd001_pf_pth_fill.jpg',
  './assets/mag981_core_buffer_coat.jpg',
  './assets/mag981_flyback_cutaway.jpg',
  './assets/mag981_hv_creepage_barriers.jpg',
  './assets/mag981_lead_strain_relief.jpg',
  './assets/mag981_toroid_construction.jpg',
  './assets/mag981_xray_defects.jpg',
  './assets/mlcc04_dc_bias_curve.jpg',
  './assets/mlcc04_flex_crack_csam.jpg',
  './assets/msl_floor_life_cycle.jpg',
  './assets/msl_pf_popcorning_csam.svg',
  './assets/msl_pf_reflow_profiles.svg',
  './assets/qml05_hybrid_pf.jpg',
  './assets/qml05_v_vs_q_flow.jpg',
  './assets/res55342_anatomy_film.svg',
  './assets/res55342_derating_rcrit.svg',
  './assets/res55342_pf_screening_defects.svg',
  './assets/res55342_pin_decoder.svg',
  './assets/ta03_anatomy_surge.jpg',
  './assets/ta03_pf_defects.jpg',
  './assets/therm_ic_heat_paths.jpg',
  './assets/therm_pf_measurement_errors.jpg',
  './assets/therm_theta_vs_psi_pitfalls.jpg',
  './assets/wb883_pf_ball_wedge.jpg',
  './assets/wb883_pf_die_attach_voids.jpg',
  './assets/wb883_pf_loop_clearance.jpg',
  './assets/wb883_pf_purple_plague.jpg',
  './assets/xo13_pf_defects.jpg',
  './assets/xo13_quartz_anatomy.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_aln_bn_epoxy_fill.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_ball_bonds.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_ball_plague_golfclub.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_bimetallic_wire_pad.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_bipolar_igbt_mesa.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_bond_over_probe_crater.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_capillary_tool_wear.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_ceramic_package_cracks.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_chip_resistor.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_crescent_stitch_post.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_die_attach.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_die_coat_conformal.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_die_edge_crack_chip.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_die_tilt_clearance.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_diffusion_junction.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_diode_2073.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_diode_backside_metal.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_diode_die_tm2073.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_diode_mesa_bevel.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_discrete_clip_sbend.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_discrete_power.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_element_eval_ead.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_endcap_weld_leaddress.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_epoxy_bleedout.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_epoxy_pad_spacing.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_epoxy_staking.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_epoxy_stringers.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_esd_reticle_setup.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_esd_workstation.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_eutectic_flipchip.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_flipchip_underfill.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_fod_nonconductive.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_fod_sealring.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_foil_wirewound_resistor.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_getter_rf_absorber.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_glass_metal_lead_seal.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_header_brazed_feedthrough.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_hybrid_passives.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_hybrid_resistor_network.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_hybrid_thickfilm_blisters.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_hybrid_thickfilm.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_hybrid_via_halo.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_inductor_winding.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_kelvin_sense_polarity.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_laser_trim_kerf.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_lcc_fillet_hybrid.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_lid_weld_preform.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_lot_traveler_signoff.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_mems_cavity.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_metallization_corrosion.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_metallization.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_mmic_rf.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_mosfet_gate_moat.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_multilayer_via_plug.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_ndbp_hook_test.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_optical_mems_3d.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_oxide_step_coverage.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_passivation_cracks.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_passivation_probe.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_passive_elements.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc05_met_bridging_clearance.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc07_met_lifting_peeling.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc100_rf_matching_moscap.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc104_ead_geometry_rha.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc105_ead_waiver_signoff.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc107_slc_underbody_bridge.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc108_bare_die_commodity.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc109_commodity_chip_res.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc110_mlcc_tantalum_tm2032.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc114_die_cavity_clearance.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc115_component_marking.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc118_igbt_channel_stop.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc119_post_clean_reinspect.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc120_preweld_tack_spot.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc16_mos_mim_capacitor.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc18_fillet_height_creep.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc22_ball_placement.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc24_purple_plague.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc27_wedge_tail_length.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc30_wire_nick_kink_sag.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc38_hybrid_lid_z_clearance.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc44_wafer_probe_scrub.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc45_poly_gate_esd_ring.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc46_die_alignment_mask.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc77_hybrid_thinfilm_adhesion.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc79_hybrid_mlcc_crack.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc81_thickfilm_bondpad.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc87_hybrid_ag_au_epoxy.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc92_hybrid_epoxy_cure.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc93_hybrid_transformer.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc94_conformal_bubble_void.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc95_hybrid_coplanarity_tilt.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pc98_mosfet_heavy_al_clip.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_pin1_marking.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_porcelain_rf_cap.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_power_mosfet_2069.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_radhard_soi_trench.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_rf_coax_launch.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_rf_flange_eutectic.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_rf_ribbon_bond.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_rf_submicron_gate.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_scribe_line_sliver.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_seal_ring_scratches.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_slc_rf_cap.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_stacked_die_3d.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_stud_bump_security.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_substrate_braze_lcc.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_substrate_header_braze.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_tantalum_cwr.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_thickfilm_overglaze_trim.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_thinfilm_resistor_die.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_vacuum_bake_n2_seal.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_wedge_bonds.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_wedge_heel_tail.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_wire_cavity_wall.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_wire_crossing_sag.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_wire_rebond_kink.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_wire_routing.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_wire_staircase_jumper.jpg',
  './DLA%20MilSpec%20Finder_files/precap-images/precap_wire_unglassivated.jpg'
];

function isResponseCacheable(response) {
  if (!response || !response.ok) return false;
  const cc = (response.headers && response.headers.get('cache-control')) || '';
  return !/no-store/i.test(cc);
}

function isLessonsCatalogPath(pathname) {
  return pathname === '/data/lessons_catalog.js' || pathname.endsWith('/data/lessons_catalog.js');
}

function sanitizeLessonsCatalogForCache(response) {
  return response.text().then((body) => {
    const cleanBody = body.replace(/\r?\n?window\.LESSONS_SITE_API\s*=\s*\{[\s\S]*?\};\s*$/, '');
    const headers = new Headers(response.headers);
    headers.delete('cache-control');
    headers.delete('pragma');
    headers.delete('content-length');
    headers.set('content-type', 'application/javascript; charset=utf-8');
    return new Response(cleanBody, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.indexOf('/api/lessons/') !== -1) return;

  // Cache-first for image plates (populated on first view); network-first for HTML/JS/CSS shell.
  if (/\.(?:jpg|jpeg|png|webp|svg)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (isResponseCacheable(response)) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request).then((response) => {
      if (response && response.ok && isLessonsCatalogPath(url.pathname)) {
        const clone = response.clone();
        sanitizeLessonsCatalogForCache(clone).then((cleanResp) => {
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, cleanResp));
        }).catch(() => {});
      } else if (isResponseCacheable(response)) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
      }
      return response;
    }).catch(() => caches.match(event.request))
  );
});

function replyToClient(event, payload) {
  if (event && event.source && typeof event.source.postMessage === 'function') {
    event.source.postMessage(payload);
    return Promise.resolve();
  }
  return self.clients.matchAll({ type: 'window' }).then((clients) => {
    clients.forEach((client) => client.postMessage(payload));
  });
}

self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (!data || !data.type) return;

  if (data.type === 'GET_CACHE_STATUS') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => Promise.all([
        Promise.all(IMAGE_ASSETS.map((u) => cache.match(u).then((hit) => (hit ? 1 : 0)))),
        Promise.all(OPTIONAL_APP_ASSETS.map((u) => cache.match(u).then((hit) => (hit ? 1 : 0))))
      ])).then(([imgHits, optHits]) => {
        const cachedCount = imgHits.reduce((sum, n) => sum + n, 0);
        const optionalCachedCount = optHits.reduce((sum, n) => sum + n, 0);
        return replyToClient(event, {
          type: 'CACHE_STATUS',
          cachedCount,
          totalCount: IMAGE_ASSETS.length,
          optionalCachedCount,
          optionalTotalCount: OPTIONAL_APP_ASSETS.length,
          fullCachedCount: optionalCachedCount + cachedCount,
          fullTotalCount: OPTIONAL_APP_ASSETS.length + IMAGE_ASSETS.length,
          coreCount: CORE_ASSETS.length,
          cacheName: CACHE_NAME
        });
      })
    );
    return;
  }

  if (data.type === 'PRECACHE_IMAGES' || data.type === 'PRECACHE_OFFLINE_PACK') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE_NAME);
      const targetUrls = data.scope === 'images' ? IMAGE_ASSETS : OPTIONAL_APP_ASSETS.concat(IMAGE_ASSETS);
      const missing = [];
      let cachedCount = 0;
      for (const u of targetUrls) {
        const hit = await cache.match(u);
        if (hit) cachedCount += 1;
        else missing.push(u);
      }
      let done = cachedCount;
      let failedCount = 0;
      const totalCount = targetUrls.length;
      const BATCH_SIZE = 6;
      for (let i = 0; i < missing.length; i += BATCH_SIZE) {
        const batch = missing.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map(async (u) => {
          try {
            const isCatalog = isLessonsCatalogPath(u);
            const resp = await fetch(u, isCatalog ? { cache: 'no-store' } : undefined);
            if (resp && resp.ok) {
              if (isCatalog) {
                const cleanResp = await sanitizeLessonsCatalogForCache(resp);
                await cache.put(u, cleanResp);
              } else {
                await cache.put(u, resp);
              }
              cachedCount += 1;
            } else {
              failedCount += 1;
            }
          } catch {
            failedCount += 1;
          } finally {
            done += 1;
          }
        }));
        await replyToClient(event, {
          type: 'PRECACHE_IMAGES_PROGRESS',
          done,
          cachedCount,
          failedCount,
          totalCount,
          complete: false
        });
      }
      await replyToClient(event, {
        type: 'PRECACHE_IMAGES_PROGRESS',
        done: totalCount,
        cachedCount,
        failedCount,
        totalCount,
        complete: true
      });
    })());
  }
});
