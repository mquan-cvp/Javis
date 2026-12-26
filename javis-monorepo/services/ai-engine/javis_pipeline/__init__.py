"""
Javis 7-Module Real-Time STEM Visualization Pipeline (M1 -> M7)
Strictly follows Javis Master Prompts (PROMPT_00 .. PROMPT_12):
- M1: IR / Whiteboard Ingest (WS /ws/whiteboard-sync)
- M2: IR Gesture Detection (One Euro Filter + RDP + Multi-Criteria Circle/Lasso Detector)
- M3: Coordinate Mapping (Homography) & Clean Vector ROI Extraction
- M4: 10-Category AI Content Classification
- M5-Part1: Visualization Suitability Assessment (SUITABLE / BORDERLINE / NOT_SUITABLE / UNCERTAIN)
- M5-Part2: 3-Tier STEM Model Matching & Registry (SymPy AST + Semantic + Subject Guard + Param Extraction)
- M6: Intent Decision Engine FSM (SHOW_BADGE / NO_SUGGESTION / WAIT_FOR_MORE_INFORMATION / CANCEL_SUGGESTION)
- M7: Passive Badge & Interactive Overlay UI on Javis Teacher Board
"""
