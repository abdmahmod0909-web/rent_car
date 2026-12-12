import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import {
  createDiscountSchema, linkDiscountsSchema, updateDiscountSchema,
  type CreateDiscountInput, type UpdateDiscountInput,
} from '@rentgo/shared';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { ZodPipe } from '../../common/pipes/zod.pipe';
import { DiscountsService } from './discounts.service';

@Roles('RENTAL_OWNER')
@Controller()
export class DiscountsController {
  constructor(private readonly discounts: DiscountsService) {}

  /** Used by both the Discounts page and the inline "Create new discount" modal on the car form (pass carIds). */
  @Post('discounts') create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createDiscountSchema)) b: CreateDiscountInput) { return this.discounts.create(u.id, b); }
  @Get('discounts') list(@CurrentUser() u: AuthUser) { return this.discounts.list(u.id); }
  @Patch('discounts/:id') update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(updateDiscountSchema)) b: UpdateDiscountInput) { return this.discounts.update(u.id, id, b); }
  @Delete('discounts/:id') remove(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.discounts.remove(u.id, id); }

  @Put('cars/mine/:id/discounts')
  link(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(linkDiscountsSchema)) b: { discountIds: string[] }) {
    return this.discounts.setCarDiscounts(u.id, id, b.discountIds);
  }
}
