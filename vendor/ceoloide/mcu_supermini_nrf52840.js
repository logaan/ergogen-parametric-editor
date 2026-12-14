export default {
  params: {
    designator: "MCU",
    side: "F",
    reversible: false,
    reverse_mount: false,
    include_traces: true,
    include_extra_pins: false,
    invert_jumpers_position: false,
    only_required_jumpers: false,
    use_rectangular_jumpers: false,
    via_size: 0.8,
    // JLCPC min is 0.56 for 1-2 layer boards, KiCad defaults to 0.8
    via_drill: 0.4,
    // JLCPC min is 0.3 for 1-2 layer boards, KiCad defaults to 0.4
    show_instructions: true,
    show_silk_labels: true,
    show_silk_labels_on_both_sides: false,
    show_via_labels: true,
    mcu_3dmodel_filename: "",
    mcu_3dmodel_xyz_offset: [0, 0, 0],
    mcu_3dmodel_xyz_rotation: [0, 0, 0],
    mcu_3dmodel_xyz_scale: [1, 1, 1],
    RAW_label: "",
    GND_label: "",
    RST_label: "",
    VCC_label: "",
    P21_label: "",
    P20_label: "",
    P19_label: "",
    P18_label: "",
    P15_label: "",
    P14_label: "",
    P16_label: "",
    P10_label: "",
    P1_label: "",
    P0_label: "",
    P2_label: "",
    P3_label: "",
    P4_label: "",
    P5_label: "",
    P6_label: "",
    P7_label: "",
    P8_label: "",
    P9_label: "",
    P101_label: "",
    P102_label: "",
    P107_label: "",
    RAW: { type: "net", value: "RAW" },
    GND: { type: "net", value: "GND" },
    RST: { type: "net", value: "RST" },
    VCC: { type: "net", value: "VCC" },
    P21: { type: "net", value: "P21" },
    P20: { type: "net", value: "P20" },
    P19: { type: "net", value: "P19" },
    P18: { type: "net", value: "P18" },
    P15: { type: "net", value: "P15" },
    P14: { type: "net", value: "P14" },
    P16: { type: "net", value: "P16" },
    P10: { type: "net", value: "P10" },
    P1: { type: "net", value: "P1" },
    P0: { type: "net", value: "P0" },
    P2: { type: "net", value: "P2" },
    P3: { type: "net", value: "P3" },
    P4: { type: "net", value: "P4" },
    P5: { type: "net", value: "P5" },
    P6: { type: "net", value: "P6" },
    P7: { type: "net", value: "P7" },
    P8: { type: "net", value: "P8" },
    P9: { type: "net", value: "P9" },
    P101: { type: "net", value: "P101" },
    P102: { type: "net", value: "P102" },
    P107: { type: "net", value: "P107" }
  },
  body: (p) => {
    const get_pin_net_name = (p2, pin_name) => {
      return p2[pin_name].name;
    };
    const get_pin_net_str = (p2, pin_name) => {
      return p2[pin_name].str;
    };
    const get_pin_label_override = (p2, pin_name) => {
      let prop_name = `${pin_name}_label`;
      return p2[prop_name];
    };
    const get_pin_label = (p2, pin_name) => {
      let label = get_pin_label_override(p2, pin_name);
      if (label == "") {
        label = get_pin_net_name(p2, pin_name);
      }
      if (label === void 0) {
        label = '""';
      }
      return label;
    };
    const gen_traces_row = (row_num) => {
      const traces2 = `
  (segment (start ${p.eaxy(p.use_rectangular_jumpers ? 4.58 : 4.775, -12.7 + row_num * 2.54)}) (end ${p.eaxy(3.4, -12.7 + row_num * 2.54)}) (width 0.25) (layer "F.Cu"))
  (segment (start ${p.eaxy(p.use_rectangular_jumpers ? -4.58 : -4.775, -12.7 + row_num * 2.54)}) (end ${p.eaxy(-3.4, -12.7 + row_num * 2.54)}) (width 0.25) (layer "F.Cu"))

  (segment (start ${p.eaxy(-7.62, -12.7 + row_num * 2.54)}) (end ${p.eaxy(p.use_rectangular_jumpers ? -5.48 : -5.5, -12.7 + row_num * 2.54)}) (width 0.25) (layer "F.Cu"))
  (segment (start ${p.eaxy(-7.62, -12.7 + row_num * 2.54)}) (end ${p.eaxy(p.use_rectangular_jumpers ? -5.48 : -5.5, -12.7 + row_num * 2.54)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(p.use_rectangular_jumpers ? 5.48 : 5.5, -12.7 + row_num * 2.54)}) (end ${p.eaxy(7.62, -12.7 + row_num * 2.54)}) (width 0.25) (layer "F.Cu"))
  (segment (start ${p.eaxy(7.62, -12.7 + row_num * 2.54)}) (end ${p.eaxy(p.use_rectangular_jumpers ? 5.48 : 5.5, -12.7 + row_num * 2.54)}) (width 0.25) (layer "B.Cu"))

  (segment (start ${p.eaxy(-2.604695, 0.23 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(3.17, 0.23 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(p.use_rectangular_jumpers ? -4.58 : -4.775, 0 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(-4.425305, 0 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(-3.700305, 0.725 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(-3.099695, 0.725 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(-4.425305, 0 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(-3.700305, 0.725 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(-3.099695, 0.725 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(-2.604695, 0.23 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))

  (segment (start ${p.eaxy(p.use_rectangular_jumpers ? 4.58 : 4.775, 0 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(4.425305, 0 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(2.594695, -0.22 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(-3.18, -0.22 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(4.425305, 0 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(3.700305, -0.725 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(3.700305, -0.725 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(3.099695, -0.725 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(3.099695, -0.725 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(2.594695, -0.22 + row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))

  (segment (start ${p.eaxy(3.17, 0.23 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(3.4, row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
  (segment (start ${p.eaxy(-3.18, -0.22 + row_num * 2.54 - 12.7)}) (end ${p.eaxy(-3.4, row_num * 2.54 - 12.7)}) (width 0.25) (layer "B.Cu"))
        `;
      return traces2;
    };
    const gen_traces = () => {
      let traces2 = "";
      for (let i = 0; i < 12; i++) {
        if (i < 4 || !p.only_required_jumpers) {
          let row_traces = gen_traces_row(i);
          traces2 += row_traces;
        }
      }
      return traces2;
    };
    const invert_pins = p.side == "B" && !p.reverse_mount && !p.reversible || p.side == "F" && p.reverse_mount && !p.reversible || !p.reverse_mount && p.reversible;
    const gen_socket_row = (row_num, pin_name_left, pin_name_right, show_via_labels, show_silk_labels) => {
      const row_offset_y = 2.54 * row_num;
      const socket_hole_num_left = 24 - row_num;
      const socket_hole_num_right = 1 + row_num;
      const via_num_left = 124 - row_num;
      const via_num_right = 101 + row_num;
      const net_left = get_pin_net_str(p, pin_name_left);
      const net_right = get_pin_net_str(p, pin_name_right);
      const via_label_left = get_pin_label(p, pin_name_left);
      const via_label_right = get_pin_label(p, pin_name_right);
      const net_silk_front_left = via_label_left;
      const net_silk_front_right = via_label_right;
      const net_silk_back_left = via_label_right;
      const net_silk_back_right = via_label_left;
      let socket_row_base = `
    ${""}
    (pad "${socket_hole_num_left}" thru_hole circle (at -7.62 ${-12.7 + row_offset_y} ${p.r}) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask") ${p.reversible && (row_num < 4 || !p.only_required_jumpers) ? p.local_net(socket_hole_num_left).str : net_left})
    (pad "${socket_hole_num_right}" thru_hole circle (at 7.62 ${-12.7 + row_offset_y} ${p.r}) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask") ${p.reversible && (row_num < 4 || !p.only_required_jumpers) ? p.local_net(socket_hole_num_right).str : net_right})
      `;
      let socket_row_vias = `
    ${""}
    (pad "${via_num_left}" thru_hole circle (at -3.4 ${-12.7 + row_offset_y} ${p.r}) (size ${p.via_size} ${p.via_size}) (drill ${p.via_drill}) (layers "*.Cu" "*.Mask") ${net_left})
    (pad "${via_num_right}" thru_hole circle (at 3.4 ${-12.7 + row_offset_y} ${p.r}) (size ${p.via_size} ${p.via_size}) (drill ${p.via_drill}) (layers "*.Cu" "*.Mask") ${net_right})
      `;
      let socket_row_rectangular_jumpers = `
    ${""}
    (pad "${socket_hole_num_left}" smd rect (at -5.48 ${-12.7 + row_offset_y} ${p.r}) (size 0.6 1.2) (layers "F.Cu" "F.Paste" "F.Mask") ${p.local_net(socket_hole_num_left).str})
    (pad "${via_num_left}" smd rect (at -4.58 ${-12.7 + row_offset_y} ${p.r}) (size 0.6 1.2) (layers "F.Cu" "F.Paste" "F.Mask") ${net_left})

    ${""}
    (pad "${via_num_right}" smd rect (at 4.58 ${-12.7 + row_offset_y} ${p.r}) (size 0.6 1.2) (layers "F.Cu" "F.Paste" "F.Mask") ${net_right})
    (pad "${socket_hole_num_right}" smd rect (at 5.48 ${-12.7 + row_offset_y} ${p.r}) (size 0.6 1.2) (layers "F.Cu" "F.Paste" "F.Mask") ${p.local_net(socket_hole_num_right).str})

    ${""}
    (pad "${socket_hole_num_left}" smd rect (at -5.48 ${-12.7 + row_offset_y} ${p.r}) (size 0.6 1.2) (layers "B.Cu" "B.Paste" "B.Mask") ${p.local_net(socket_hole_num_left).str})
    (pad "${via_num_right}" smd rect (at -4.58 ${-12.7 + row_offset_y} ${p.r}) (size 0.6 1.2) (layers "B.Cu" "B.Paste" "B.Mask") ${net_right})

    ${""}
    (pad "${via_num_left}" smd rect (at 4.58 ${-12.7 + row_offset_y} ${p.r}) (size 0.6 1.2) (layers "B.Cu" "B.Paste" "B.Mask") ${net_left})
    (pad "${socket_hole_num_right}" smd rect (at 5.48 ${-12.7 + row_offset_y} ${p.r}) (size 0.6 1.2) (layers "B.Cu" "B.Paste" "B.Mask") ${p.local_net(socket_hole_num_right).str})
        `;
      let socket_row_chevron_jumpers = `
    ${""}
    (pad "${socket_hole_num_left}" smd custom (at -5.5 ${-12.7 + row_offset_y} ${p.r}) (size 0.2 0.2) (layers "F.Cu" "F.Paste" "F.Mask") ${p.local_net(socket_hole_num_left).str}
      (zone_connect 2)
      (options (clearance outline) (anchor rect))
      (primitives
        (gr_poly (pts
          (xy -0.5 -0.625) (xy -0.25 -0.625) (xy 0.25 0) (xy -0.25 0.625) (xy -0.5 0.625)
      ) (width 0) (fill yes))
    ))
    (pad "${via_num_left}" smd custom (at -4.775 ${-12.7 + row_offset_y} ${p.r}) (size 0.2 0.2) (layers "F.Cu" "F.Paste" "F.Mask") ${net_left}
      (zone_connect 2)
      (options (clearance outline) (anchor rect))
      (primitives
        (gr_poly (pts
          (xy -0.65 -0.625) (xy 0.5 -0.625) (xy 0.5 0.625) (xy -0.65 0.625) (xy -0.15 0)
      ) (width 0) (fill yes))
    ))

    ${""}
    (pad "${via_num_right}" smd custom (at 4.775 ${-12.7 + row_offset_y} ${180 + p.r}) (size 0.2 0.2) (layers "F.Cu" "F.Paste" "F.Mask") ${net_right}
      (zone_connect 2)
      (options (clearance outline) (anchor rect))
      (primitives
        (gr_poly (pts
          (xy -0.65 -0.625) (xy 0.5 -0.625) (xy 0.5 0.625) (xy -0.65 0.625) (xy -0.15 0)
      ) (width 0) (fill yes))
    ))
    (pad "${socket_hole_num_right}" smd custom (at 5.5 ${-12.7 + row_offset_y} ${180 + p.r}) (size 0.2 0.2) (layers "F.Cu" "F.Paste" "F.Mask") ${p.local_net(socket_hole_num_right).str}
      (zone_connect 2)
      (options (clearance outline) (anchor rect))
      (primitives
        (gr_poly (pts
          (xy -0.5 -0.625) (xy -0.25 -0.625) (xy 0.25 0) (xy -0.25 0.625) (xy -0.5 0.625)
      ) (width 0) (fill yes))
    ))

    ${""}
    (pad "${socket_hole_num_left}" smd custom (at -5.5 ${-12.7 + row_offset_y} ${p.r}) (size 0.2 0.2) (layers "B.Cu" "B.Paste" "B.Mask") ${p.local_net(socket_hole_num_left).str}
      (zone_connect 2)
      (options (clearance outline) (anchor rect))
      (primitives
        (gr_poly (pts
          (xy -0.5 0.625) (xy -0.25 0.625) (xy 0.25 0) (xy -0.25 -0.625) (xy -0.5 -0.625)
      ) (width 0) (fill yes))
    ))

    (pad "${via_num_right}" smd custom (at -4.775 ${-12.7 + row_offset_y} ${p.r}) (size 0.2 0.2) (layers "B.Cu" "B.Paste" "B.Mask") ${net_right}
      (zone_connect 2)
      (options (clearance outline) (anchor rect))
      (primitives
        (gr_poly (pts
          (xy -0.65 0.625) (xy 0.5 0.625) (xy 0.5 -0.625) (xy -0.65 -0.625) (xy -0.15 0)
      ) (width 0) (fill yes))
    ))

    ${""}
    (pad "${via_num_left}" smd custom (at 4.775 ${-12.7 + row_offset_y} ${180 + p.r}) (size 0.2 0.2) (layers "B.Cu" "B.Paste" "B.Mask") ${net_left}
      (zone_connect 2)
      (options (clearance outline) (anchor rect))
      (primitives
        (gr_poly (pts
          (xy -0.65 0.625) (xy 0.5 0.625) (xy 0.5 -0.625) (xy -0.65 -0.625) (xy -0.15 0)
      ) (width 0) (fill yes))
    ))
    (pad "${socket_hole_num_right}" smd custom (at 5.5 ${-12.7 + row_offset_y} ${180 + p.r}) (size 0.2 0.2) (layers "B.Cu" "B.Paste" "B.Mask") ${p.local_net(socket_hole_num_right).str}
      (zone_connect 2)
      (options (clearance outline) (anchor rect))
      (primitives
        (gr_poly (pts
          (xy -0.5 0.625) (xy -0.25 0.625) (xy 0.25 0) (xy -0.25 -0.625) (xy -0.5 -0.625)
      ) (width 0) (fill yes))
    ))
        `;
      let socket_row = socket_row_base;
      if (p.reversible && (row_num < 4 || !p.only_required_jumpers)) {
        socket_row += socket_row_vias;
        if (p.use_rectangular_jumpers) {
          socket_row += socket_row_rectangular_jumpers;
        } else {
          socket_row += socket_row_chevron_jumpers;
        }
      }
      if (show_silk_labels == true) {
        if (p.reversible || p.show_silk_labels_on_both_sides || p.side == "F") {
          if (row_num != 10 || !p.include_extra_pins || p.include_extra_pins && invert_pins && !p.reversible || p.include_extra_pins && !p.only_required_jumpers && p.reversible) {
            socket_row += `
    (fp_text user "${net_silk_front_left}" (at -${p.reversible && (row_num < 4 || !p.only_required_jumpers) ? net_silk_front_left.length > 2 ? 1.45 : 2.04 : 4.47} ${-12.7 + row_offset_y} ${p.r}) (layer "F.SilkS")
      (effects (font (size 1 1) (thickness 0.15)))
    )
            `;
          }
          if (row_num != 10 || !p.include_extra_pins || p.include_extra_pins && !invert_pins && !p.reversible || p.include_extra_pins && !p.only_required_jumpers && p.reversible) {
            socket_row += `
    (fp_text user "${net_silk_front_right}" (at ${p.reversible && (row_num < 4 || !p.only_required_jumpers) ? net_silk_front_right.length > 2 ? 1.45 : 2.04 : 4.47} ${-12.7 + row_offset_y} ${p.r}) (layer "F.SilkS")
      (effects (font (size 1 1) (thickness 0.15)))
    )
            `;
          }
        }
        if (p.reversible || p.show_silk_labels_on_both_sides || p.side == "B") {
          if (row_num != 10 || !p.include_extra_pins || p.include_extra_pins && !invert_pins && !p.reversible || p.include_extra_pins && !p.only_required_jumpers && p.reversible) {
            socket_row += `
    (fp_text user "${net_silk_back_left}" (at ${p.reversible ? "-" : ""}${p.reversible && (row_num < 4 || !p.only_required_jumpers) ? net_silk_back_left.length > 2 ? 1.45 : 2.04 : 4.47} ${-12.7 + row_offset_y} ${p.r}) (layer "B.SilkS")
      (effects (font (size 1 1) (thickness 0.15)) (justify mirror))
    )
            `;
          }
          if (row_num != 10 || !p.include_extra_pins || p.include_extra_pins && invert_pins && !p.reversible || p.include_extra_pins && !p.only_required_jumpers && p.reversible) {
            socket_row += `
    (fp_text user "${net_silk_back_right}" (at ${p.reversible ? "" : "-"}${p.reversible && (row_num < 4 || !p.only_required_jumpers) ? net_silk_back_right.length > 2 ? 1.45 : 2.04 : 4.47} ${-12.7 + row_offset_y} ${p.r}) (layer "B.SilkS")
      (effects (font (size 1 1) (thickness 0.15)) (justify mirror))
    )
            `;
          }
        }
      }
      if (show_via_labels && (p.reversible && (row_num < 4 || !p.only_required_jumpers))) {
        socket_row += `
    ${""}
    (fp_text user "${via_label_left}" (at -3.262 ${-13.5 + row_offset_y} ${p.r}) (layer "F.Fab")
      (effects (font (size 0.5 0.5) (thickness 0.08)))
    )
    (fp_text user "${via_label_right}" (at 3.262 ${-13.5 + row_offset_y} ${p.r}) (layer "F.Fab")
      (effects (font (size 0.5 0.5) (thickness 0.08)))
    )

    ${""}
    (fp_text user "${via_label_left}" (at -3.262 ${-13.5 + row_offset_y} ${180 + p.r}) (layer "B.Fab")
      (effects (font (size 0.5 0.5) (thickness 0.08)) (justify mirror))
    )
    (fp_text user "${via_label_right}" (at 3.262 ${-13.5 + row_offset_y} ${180 + p.r}) (layer "B.Fab")
      (effects (font (size 0.5 0.5) (thickness 0.08)) (justify mirror))
    )
          `;
      }
      return socket_row;
    };
    const gen_socket_rows = (show_via_labels, show_silk_labels) => {
      const pin_names = [
        // The pin matrix below assumes PCB is mounted with the MCU
        // facing away from the PCB (reverse_mount = false) on the
        // Front side. It should be inverted for reverse_mount = true
        // or when mounted on teh Back
        ["P1", "RAW"],
        ["P0", "GND"],
        ["GND", "RST"],
        ["GND", "VCC"],
        ["P2", "P21"],
        ["P3", "P20"],
        ["P4", "P19"],
        ["P5", "P18"],
        ["P6", "P15"],
        ["P7", "P14"],
        ["P8", "P16"],
        ["P9", "P10"]
      ];
      let socket_rows2 = "";
      for (let i = 0; i < pin_names.length; i++) {
        let pin_name_left = pin_names[i][invert_pins ? 1 : 0];
        let pin_name_right = pin_names[i][invert_pins ? 0 : 1];
        const socket_row = gen_socket_row(
          i,
          pin_name_left,
          pin_name_right,
          show_via_labels,
          show_silk_labels
        );
        socket_rows2 += socket_row;
      }
      if (show_silk_labels == true) {
        if (p.reversible || p.show_silk_labels_on_both_sides || p.side == "F") {
          socket_rows2 += `
    (fp_line (start 6.29 -14.03) (end 8.95 -14.03) (layer "F.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start 6.29 -14.03) (end 6.29 16.57) (layer "F.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start 6.29 16.57) (end 8.95 16.57) (layer "F.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start -6.29 -14.03) (end -6.29 16.57) (layer "F.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start 8.95 -14.03) (end 8.95 16.57) (layer "F.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start -8.95 -14.03) (end -6.29 -14.03) (layer "F.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start -8.95 -14.03) (end -8.95 16.57) (layer "F.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start -8.95 16.57) (end -6.29 16.57) (layer "F.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start ${invert_pins ? "" : "-"}6.29 -11.43) (end ${invert_pins ? "" : "-"}8.95 -11.43) (layer "F.SilkS") (stroke (width 0.12) (type solid)))
            `;
        }
        if (p.reversible || p.show_silk_labels_on_both_sides || p.side == "B") {
          socket_rows2 += `
    (fp_line (start -6.29 -14.03) (end -8.95 -14.03) (layer "B.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start -6.29 -14.03) (end -6.29 16.57) (layer "B.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start -6.29 16.57) (end -8.95 16.57) (layer "B.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start -8.95 -14.03) (end -8.95 16.57) (layer "B.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start 8.95 -14.03) (end 6.29 -14.03) (layer "B.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start 8.95 -14.03) (end 8.95 16.57) (layer "B.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start 8.95 16.57) (end 6.29 16.57) (layer "B.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start 6.29 -14.03) (end 6.29 16.57) (layer "B.SilkS") (stroke (width 0.12) (type solid)))
    (fp_line (start ${invert_pins ? p.reversible ? "-" : "" : p.reversible ? "" : "-"}8.95 -11.43) (end ${invert_pins ? p.reversible ? "-" : "" : p.reversible ? "" : "-"}6.29 -11.43) (layer "B.SilkS") (stroke (width 0.12) (type solid)))
          `;
        }
      }
      return socket_rows2;
    };
    const common_top = `
  (footprint "ceoloide:mcu_supermini_nrf52840"
    (layer "${p.side}.Cu")
    ${p.at}
    (property "Reference" "${p.ref}"
      (at 0 -15 ${p.r})
      (layer "${p.side}.SilkS")
      ${p.ref_hide}
      (effects (font (size 1 1) (thickness 0.15)))
    )
    (attr exclude_from_pos_files exclude_from_bom)

    ${""}
    (fp_line (start 3.556 -17.20) (end 3.556 -16.51) (layer "Dwgs.User") (stroke (width 0.15) (type solid)))
    (fp_line (start -3.81 -16.51) (end -3.81 -17.20) (layer "Dwgs.User") (stroke (width 0.15) (type solid)))
    (fp_line (start -3.81 -17.20) (end 3.556 -17.20) (layer "Dwgs.User") (stroke (width 0.15) (type solid)))


  ${""}
    (fp_line (start -8.89 -16.51) (end 8.89 -16.51) (layer "Dwgs.User") (stroke (width 0.15) (type solid)))
    (fp_line (start -8.89 -16.51) (end -8.89 16.57) (layer "Dwgs.User") (stroke (width 0.15) (type solid)))
    (fp_line (start 8.89 -16.51) (end 8.89 16.57) (layer "Dwgs.User") (stroke (width 0.15) (type solid)))
    (fp_line (start -8.89 16.57) (end 8.89 16.57) (layer "Dwgs.User") (stroke (width 0.15) (type solid)))
    `;
    const instructions = `
    (fp_text user "R hand back side (M${!p.reverse_mount ? "\u2191" : "\u2193"})" (at 0 -15.245 ${p.r}) (layer "F.SilkS")
      (effects (font (size 1 1) (thickness 0.15)))
    )
    (fp_text user "L hand back side (M${!p.reverse_mount ? "\u2191" : "\u2193"})" (at 0 -15.245 ${p.r}) (layer "B.SilkS")
      (effects (font (size 1 1) (thickness 0.15)) (justify mirror))
    )
    `;
    const socket_rows = gen_socket_rows(
      p.show_via_labels,
      p.show_silk_labels
    );
    const traces = gen_traces();
    const extra_pins = `
    (pad "25" thru_hole circle (at ${invert_pins ? "" : "-"}4.54 ${-13.2548 + 25.4} ${p.r}) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask") ${p.P101})
    (pad "26" thru_hole circle (at ${invert_pins ? "" : "-"}2.00 ${-13.2548 + 25.4} ${p.r}) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask") ${p.P102})
    (pad "27" thru_hole circle (at ${invert_pins ? "-" : ""}0.54 ${-13.2548 + 25.4} ${p.r}) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask") ${p.P107})
    `;
    const extra_pins_reversible = `
    (pad "25" thru_hole circle (at ${invert_pins ? "" : "-"}4.54 ${-13.2548 + 25.4} ${p.r}) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask") ${p.P101})
    (pad "26" thru_hole circle (at ${invert_pins ? "" : "-"}2.00 ${-13.2548 + 25.4} ${p.r}) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask") ${p.P102})
    (pad "28" thru_hole circle (at ${invert_pins ? "-" : ""}4.54 ${-13.2548 + 25.4} ${p.r}) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask") ${p.P101})
    (pad "29" thru_hole circle (at ${invert_pins ? "-" : ""}2.00 ${-13.2548 + 25.4} ${p.r}) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask") ${p.P102})
    `;
    const mcu_3dmodel = `
    (model ${p.mcu_3dmodel_filename}
      (offset (xyz ${p.mcu_3dmodel_xyz_offset[0]} ${p.mcu_3dmodel_xyz_offset[1]} ${p.mcu_3dmodel_xyz_offset[2]}))
      (scale (xyz ${p.mcu_3dmodel_xyz_scale[0]} ${p.mcu_3dmodel_xyz_scale[1]} ${p.mcu_3dmodel_xyz_scale[2]}))
      (rotate (xyz ${p.mcu_3dmodel_xyz_rotation[0]} ${p.mcu_3dmodel_xyz_rotation[1]} ${p.mcu_3dmodel_xyz_rotation[2]}))
    )
    `;
    return `
    ${""}
    ${common_top}
    ${socket_rows}
    ${p.include_extra_pins && !p.reversible ? extra_pins : ""}
    ${p.include_extra_pins && p.reversible && p.only_required_jumpers ? extra_pins_reversible : ""}
    ${p.reversible && p.show_instructions ? instructions : ""}
    ${p.mcu_3dmodel_filename ? mcu_3dmodel : ""}
  )

  ${""}
  ${p.reversible && p.include_traces ? traces : ""}
    `;
  }
};
