import { getQuestionLibraryAction } from '@/app/admin/questions/actions'
import { QuestionRow } from '@/components/admin/question-row'
import { QuestionFormDialog } from '@/components/admin/question-form-dialog'
import { AdminOfflineToast } from '@/components/admin/admin-offline-toast'
import { admin } from '@/locales/vi/admin'

export default async function AdminQuestionsPage() {
  const result = await getQuestionLibraryAction()

  return (
    <div className="flex flex-col gap-6">
      <AdminOfflineToast />

      {'error' in result ? (
        <>
          <h1 className="text-heading">{admin.questionsHeading}</h1>
          <p className="text-body text-muted-foreground">{admin.questionsLoadFailed}</p>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-heading">{admin.questionsHeading}</h1>
            <QuestionFormDialog mode="create" skills={result.data.skills} trigger={admin.createQuestionCta} />
          </div>

          {result.data.questions.length === 0 ? (
            <p className="text-body text-muted-foreground">{admin.questionsEmpty}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {result.data.questions.map((question) => (
                <li key={question.id}>
                  <QuestionRow question={question} skills={result.data.skills} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
