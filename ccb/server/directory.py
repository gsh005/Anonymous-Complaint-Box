"""Mock staff/student directory used by the guided form so that every student picks the
same target_id for the same person (needed for duplicate-target and escrow matching).
Public information only. Students can also type an ID that is not listed."""
TARGETS = [
    {"id": "teacher:CS-011", "label": "Prof. A. Rao (Computer Science)"},
    {"id": "teacher:CS-042", "label": "Dr. M. Iyer (Computer Science)"},
    {"id": "teacher:EC-007", "label": "Prof. S. Kulkarni (Electronics)"},
    {"id": "teacher:ME-019", "label": "Dr. P. Shetty (Mechanical)"},
    {"id": "teacher:MA-003", "label": "Prof. R. Nair (Mathematics)"},
    {"id": "staff:ADM-101", "label": "Admissions office clerk"},
    {"id": "staff:EXM-204", "label": "Examination section staff"},
    {"id": "staff:HST-310", "label": "Hostel warden (Block B)"},
    {"id": "staff:LIB-022", "label": "Library desk staff"},
    {"id": "staff:SEC-401", "label": "Campus security (night shift)"},
    {"id": "senior:CLUB-ROBOTICS", "label": "Robotics club seniors"},
    {"id": "organizer:FEST-2026", "label": "Annual fest organising team"},
]
