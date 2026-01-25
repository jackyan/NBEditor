import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { COSService } from '../services/cos.service';
import { createReadStream, promises as fsPromises } from 'fs';

const uploadStorage = diskStorage({
  destination: './uploads',
  filename: (req, file, callback) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    const ext = extname(file.originalname);
    callback(null, `${uniqueSuffix}${ext}`);
  },
});

@Controller('upload')
export class UploadController {
  private cosService: COSService | null = null;
  private storageMode: string;

  constructor(private configService: ConfigService) {
    this.storageMode = this.configService.get<string>('STORAGE_MODE', 'local');
    fsPromises.mkdir('./uploads', { recursive: true }).catch(() => null);

    if (this.storageMode === 'cos') {
      const secretId = this.configService.get<string>('COS_SECRET_ID');
      const secretKey = this.configService.get<string>('COS_SECRET_KEY');
      const bucket = this.configService.get<string>('COS_BUCKET');
      const region = this.configService.get<string>('COS_REGION');
      const customDomain = this.configService.get<string>('COS_CUSTOM_DOMAIN');

      if (secretId && secretKey && bucket && region) {
        this.cosService = new COSService({
          secretId,
          secretKey,
          bucket,
          region,
          customDomain,
        });
      }
    }
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: uploadStorage,
      fileFilter: (req, file, callback) => {
        if (!file.mimetype.match(/\/(jpg|jpeg|png|gif|webp)$/)) {
          return callback(new BadRequestException('只支持图片文件'), false);
        }
        callback(null, true);
      },
      limits: {
        fileSize: 5 * 1024 * 1024, // 5MB
      },
    }),
  )
  async uploadFile(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('请上传文件');
    }

    // Multer 默认按 latin1 解码文件名，这里转成 UTF-8，避免中文乱码
    const originalName = Buffer.from(file.originalname, 'latin1').toString(
      'utf8',
    );

    const filename = file.filename;

    // 如果使用 COS 存储
    if (this.storageMode === 'cos' && this.cosService) {
      try {
        const stream = createReadStream(file.path);
        const result = await this.cosService.uploadFile(stream, filename);
        await fsPromises.unlink(file.path).catch(() => null);
        return {
          url: result.url,
          filename: originalName,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new BadRequestException(`上传到云存储失败: ${message}`);
      }
    }

    // 默认使用本地存储
    const url = `http://localhost:4000/uploads/${filename}`;
    return {
      url,
      filename: originalName,
    };
  }
}
