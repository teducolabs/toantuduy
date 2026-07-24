'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import type { GradeBand } from '@prisma/client'
import { deleteQuestionAction } from '@/app/admin/questions/actions'
import { useOnlineStatus } from '@/components/student/use-online-status'
import { QuestionFormDialog } from '@/components/admin/question-form-dialog'
import { admin } from '@/locales/vi/admin'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

// Server→Client boundary: only plain serializable fields cross in.
export type QuestionRowProps = {
  question: {
    id: string
    prompt: string
    skillName: string
    gradeBand: GradeBand
    difficultyLevel: number
    imageUrl: string | null
    choices: string[]
    correctAnswer: string
    skillId: string
  }
  skills: { id: string; name: string }[]
}

export function QuestionRow({ question, skills }: QuestionRowProps) {
  const isOnline = useOnlineStatus()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  function handleDeleteOpenChange(nextOpen: boolean) {
    setDeleteOpen(nextOpen)
    if (!nextOpen) setDeleteError(null)
  }

  async function handleDelete() {
    setDeleteError(null)
    setIsSubmitting(true)
    try {
      const result = await deleteQuestionAction({ id: question.id })
      if ('error' in result) {
        // QUESTION_IN_USE stays inline in the open dialog (D2)
        setDeleteError(result.error.code === 'QUESTION_IN_USE' ? admin.questionInUse : admin.questionDeleteFailed)
        return
      }
      toast.success(admin.questionDeletedToast)
      // Row removal comes from revalidatePath's re-render — no local list state.
      setDeleteOpen(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Card className="rounded-brand-sm">
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-body line-clamp-1 font-semibold">{question.prompt}</p>
          <p className="text-sm text-muted-foreground">
            {question.skillName} · {admin.gradeBandLabels[question.gradeBand]} ·{' '}
            {admin.questionDifficultyShort(question.difficultyLevel)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <QuestionFormDialog mode="edit" skills={skills} question={question} trigger={admin.editQuestionCta} />

          <AlertDialog open={deleteOpen} onOpenChange={handleDeleteOpenChange}>
            <AlertDialogTrigger
              render={<Button variant="outline" className="min-h-11" disabled={isSubmitting || !isOnline} />}
            >
              {admin.deleteQuestionCta}
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{admin.deleteQuestionTitle}</AlertDialogTitle>
                <AlertDialogDescription>{admin.deleteQuestionDescription}</AlertDialogDescription>
              </AlertDialogHeader>
              {deleteError && (
                <p role="alert" className="text-sm text-feedback-incorrect">
                  {deleteError}
                </p>
              )}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isSubmitting}>{admin.cancelCta}</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} disabled={isSubmitting || !isOnline}>
                  {isSubmitting ? admin.submitting : admin.deleteQuestionCta}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardContent>
    </Card>
  )
}
