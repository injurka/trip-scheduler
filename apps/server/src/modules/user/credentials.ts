import type { z } from 'zod'
import type { SignInInputSchema } from './user.schemas'
import { authUtils } from '~/lib/auth.utils'
import { createTRPCError } from '~/lib/trpc'
import { userRepository } from '~/repositories/user.repository'

export async function verifyCredentials(input: z.infer<typeof SignInInputSchema>) {
  const user = await userRepository.findByEmail(input.email)

  if (!user || !user.password) {
    throw createTRPCError('UNAUTHORIZED', 'Неверный email или пароль.')
  }

  if (!user.emailVerified) {
    throw createTRPCError('UNAUTHORIZED', 'Пожалуйста, подтвердите ваш email перед входом.')
  }

  const isPasswordValid = await authUtils.passwords.verify(input.password, user.password)
  if (!isPasswordValid) {
    throw createTRPCError('UNAUTHORIZED', 'Неверный email или пароль.')
  }

  const { password, ...userWithoutPassword } = user
  return userWithoutPassword
}
