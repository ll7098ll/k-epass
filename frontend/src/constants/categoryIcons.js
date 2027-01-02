import {
  LayoutGrid,
  Cpu,
  GraduationCap,
  BookOpen,
  Building2,
  Briefcase,
  Baby,
  HeartHandshake,
  Users,
  ShieldAlert,
  Landmark,
  Globe2,
  School,
  FileText,
  FlaskConical,
  Newspaper,
  Scale,
  BookMarked,
} from 'lucide-react';

export const CATEGORY_ICON_MAP = {
  '전체': LayoutGrid,
  'AI/디지털 교육': Cpu,
  'AI·디지털 교육': Cpu,
  '대입·수능·평가': GraduationCap,
  '교육과정·수업': BookOpen,
  '고등교육·대학': Building2,
  '고등교육': Building2,
  '진로·직업·평생': Briefcase,
  '유아·돌봄·복지': Baby,
  '교육 복지/늘봄': Baby,
  '특수·다문화·포용': HeartHandshake,
  '교원·연수·인사': Users,
  '교권/안전': ShieldAlert,
  '교권·안전·인성': ShieldAlert,
  '교육행정·재정·자치': Landmark,
  '글로벌 교육동향': Globe2,
  '초중등교육': School,
};

export const DOC_TYPE_ICON_MAP = {
  '전체': LayoutGrid,
  press: FileText,
  research: FlaskConical,
  media: Newspaper,
  legislation: Scale,
  academic: BookMarked,
};

export function getCategoryIcon(category) {
  return CATEGORY_ICON_MAP[category] || LayoutGrid;
}

export function getDocTypeIcon(docType) {
  return DOC_TYPE_ICON_MAP[docType] || FileText;
}

export function shortenSourceName(name = '') {
  if (!name) return '';
  return name
    .replace(/특별시교육청|광역시교육청|특별자치시교육청|특별자치도교육청|도교육청/g, '교육청')
    .replace(/대한민국\s+/g, '')
    .replace(/한국교육과정평가원/g, 'KICE')
    .replace(/한국교육개발원/g, 'KEDI')
    .replace(/한국교육학술정보원/g, 'KERIS')
    .replace(/한국직업능력연구원/g, 'KRIVET')
    .replace(/교육부/g, '교육부')
    .trim();
}
