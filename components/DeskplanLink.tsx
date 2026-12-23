import { Box, ExternalLink } from "lucide-react";

export default function DeskplanLink() {
  return (
    <a className="btn block deskplan-link" href="/deskplan" target="_blank" rel="noopener noreferrer" aria-label="3D 책상 배치 (새 탭에서 열기)" title="3D 책상 배치 시뮬레이터를 새 탭에서 열기">
      <Box size={17} aria-hidden="true" />
      3D 책상 배치
      <ExternalLink size={14} aria-hidden="true" />
    </a>
  );
}
