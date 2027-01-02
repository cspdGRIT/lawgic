import data from './lawSchool.json'

// Written by Lawgic, following Osmania University's 2024-25 LL.B. (3-YDC) papers. The JSON
// is a copy of backend/app/data/law_school.json, which the study helper answers from.
export type Course = 'general' | 'honours'

export interface Subject {
  id: string
  title: string
  subtitle: string | null
  about: string
  update: string | null
  units: { title: string; text: string }[]
  cases: { name: string; point: string }[]
  questions: { kind: string; text: string }[]
  /** Which topics came up in which exam, oldest exam first; `asked` holds indexes into `papers`. */
  past: {
    papers: { when: string; url: string }[]
    topics: { topic: string; unit: number; asked: number[] }[]
  } | null
}

const { courses, subjects } = data as { courses: Record<Course, string[][][]>; subjects: Subject[] }

const BY_ID = new Map(subjects.map((s) => [s.id, s]))

export const getSubject = (id: string) => BY_ID.get(id)

/** Papers in order; a paper with several subjects is "choose one". */
export const semesterPapers = (course: Course, semester: number): Subject[][] =>
  courses[course][semester - 1].map((paper) => paper.map((id) => BY_ID.get(id)!))

export function semesterOf(course: Course, id: string): number | null {
  const index = courses[course].findIndex((papers) => papers.some((p) => p.includes(id)))
  return index < 0 ? null : index + 1
}

export const SYLLABUS: Record<Course, string> = {
  general: 'https://www.osmania.ac.in/lawcollege/syllabus/LLB%203YDC%20Syllabus%202024-2025.pdf',
  honours: 'https://www.osmania.ac.in/Syllabua2024-2025/UG2024%202025/Law2024-25/LLB%20HONOURS.pdf',
}

const BLOG = 'https://aaradhyalaw.blogspot.com'
export const BLOG_HOME = `${BLOG}/`

/** The Aaradhya Law blog's own pages, linked and not copied. */
export const BLOG_LINKS: { papers: string; questions: string; audio: string }[] = [
  ['p/previousquestionpapers', 'p/semester-important-questions', '2019/03/first-semester-audio-explanations'],
  ['p/second-semester-previous-question-papers', 'p/secondsemimportantquestions', '2020/03/second-semester-audio-explanations'],
  ['p/second-semester-1', 'p/blog-page_16', '2019/01/third-semester-audio-explanations'],
  ['p/previous-question-papers-4th-semester-1', 'p/previous-question-papers-4th-semester', '2018/12/4th-semester-audio-recordings'],
  ['p/blog-page_30', 'p/semester-important-questions-general-1', '2019/01/5th-semester-audio-explanations-1'],
  ['p/previous-question-papers6th-semester', 'p/important-questions-6th-semester', '2020/05/llb-6th-semester-audios'],
].map(([papers, questions, audio]) => ({
  papers: `${BLOG}/${papers}.html`, questions: `${BLOG}/${questions}.html`, audio: `${BLOG}/${audio}.html`,
}))
