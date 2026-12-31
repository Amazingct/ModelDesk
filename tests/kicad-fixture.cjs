const board = right => `(kicad_pcb (version 20240108) (generator "pcbnew")
  (general (thickness 1.6)) (paper "A4")
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (36 "B.SilkS" user "B.Silkscreen")
    (37 "F.SilkS" user "F.Silkscreen") (44 "Edge.Cuts" user))
  (setup (pad_to_mask_clearance 0))
  (net 0 "")
  (gr_rect (start 0 0) (end ${right} 25) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts"))
  (gr_text "IO BOARD" (at 18 10) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.2))))
  (segment (start 5 15) (end 28 15) (width 1.2) (layer "F.Cu") (net 0))
)`;
const sch = `(kicad_sch (version 20231120) (generator "eeschema")
  (uuid 10000000-0000-4000-8000-000000000000) (paper "A4") (lib_symbols)
  (text "Connector test" (at 90 60 0) (effects (font (size 3 3))))
  (sheet_instances (path "/" (page "1"))))`;
module.exports = { board, sch };
