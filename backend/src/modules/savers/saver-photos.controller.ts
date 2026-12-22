import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Injectable,
  Ip,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  type PipeTransform,
  Put,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { AuthUser } from '../../common/types/auth-user.js';
import {
  MAX_IMAGE_BYTES,
  type PhotoKind,
  SaverPhotosService,
  type UploadedImage,
} from './saver-photos.service.js';

const id = new ParseUUIDPipe();

/** `photo` or `id-photo`; anything else is not a route (404). */
@Injectable()
class PhotoKindPipe implements PipeTransform<string, PhotoKind> {
  transform(value: string): PhotoKind {
    if (value === 'photo' || value === 'id-photo') return value;
    throw new NotFoundException();
  }
}
const kind = new PhotoKindPipe();

const imageUpload = FileInterceptor('file', {
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
});
const kindParam = ApiParam({ name: 'kind', enum: ['photo', 'id-photo'] });
const fileBody = ApiBody({
  schema: {
    type: 'object',
    properties: { file: { type: 'string', format: 'binary' } },
    required: ['file'],
  },
});

function image({ data, contentType }: { data: Buffer; contentType: string }) {
  return new StreamableFile(data, {
    type: contentType,
    length: data.length,
    disposition: 'inline',
  });
}

/**
 * Saver photos and national ID images: `photo` or `id-photo`. Multipart
 * upload in a field named `file`: JPEG, PNG or WebP, at most 5 MB.
 */
@ApiTags('savers')
@Controller('savers')
export class SaverPhotosController {
  constructor(private readonly photos: SaverPhotosService) {}

  /** A saver's own photo or ID image. */
  @ApiBearerAuth()
  @kindParam
  @Roles('SAVER')
  @Get('me/:kind')
  @Header('Cache-Control', 'private, max-age=86400')
  async readOwn(
    @Param('kind', kind) k: PhotoKind,
    @CurrentUser() user: AuthUser,
  ) {
    return image(await this.photos.read(user.id, k));
  }

  /** Right after signing up in the app: add the photo or ID image (24 hours, while pending). */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @kindParam
  @ApiConsumes('multipart/form-data')
  @fileBody
  @UseInterceptors(imageUpload)
  @Put('register/:id/:kind')
  uploadAtSignUp(
    @Param('id', id) saverId: string,
    @Param('kind', kind) k: PhotoKind,
    @UploadedFile() file: UploadedImage | undefined,
    @Ip() ip: string,
  ) {
    return this.photos.upload(saverId, k, file, {
      signUp: true,
      ipAddress: ip,
    });
  }

  /** Add or replace a saver's photo or ID image, on the web or in the field. */
  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @kindParam
  @ApiConsumes('multipart/form-data')
  @fileBody
  @UseInterceptors(imageUpload)
  @Put(':id/:kind')
  upload(
    @Param('id', id) saverId: string,
    @Param('kind', kind) k: PhotoKind,
    @UploadedFile() file: UploadedImage | undefined,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    return this.photos.upload(saverId, k, file, { actor: user, ipAddress: ip });
  }

  /** The image itself. */
  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @kindParam
  @Get(':id/:kind')
  @Header('Cache-Control', 'private, max-age=86400')
  async read(
    @Param('id', id) saverId: string,
    @Param('kind', kind) k: PhotoKind,
  ) {
    return image(await this.photos.read(saverId, k));
  }

  @ApiBearerAuth()
  @Roles('SUPER_ADMIN', 'ADMIN')
  @kindParam
  @Delete(':id/:kind')
  @HttpCode(204)
  async remove(
    @Param('id', id) saverId: string,
    @Param('kind', kind) k: PhotoKind,
    @CurrentUser() user: AuthUser,
    @Ip() ip: string,
  ) {
    await this.photos.remove(saverId, k, user, ip);
  }
}
