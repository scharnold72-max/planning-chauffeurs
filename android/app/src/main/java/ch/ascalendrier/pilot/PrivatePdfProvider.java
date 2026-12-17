package ch.ascalendrier.pilot;
import android.content.*;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;
import java.util.List;

/** Read-only temporary PDF shares. Access is granted only to the selected PDF viewer. */
public class PrivatePdfProvider extends ContentProvider {
 @Override public boolean onCreate(){return true;}
 static File root(Context c){return new File(c.getCacheDir(),"agent-pdfs");}
 private File resolve(Uri uri)throws FileNotFoundException{
  List<String> parts=uri.getPathSegments();
  if(parts.size()!=2||!parts.get(0).matches("[a-f0-9-]{36}")||parts.get(1).contains("/")||parts.get(1).contains("\\")||!parts.get(1).toLowerCase(java.util.Locale.ROOT).endsWith(".pdf"))throw new FileNotFoundException();
  File f=new File(new File(root(getContext()),parts.get(0)),parts.get(1));
  try{if(!f.getCanonicalPath().startsWith(root(getContext()).getCanonicalPath()+File.separator)||!f.isFile())throw new FileNotFoundException();}catch(IOException e){throw new FileNotFoundException();}
  return f;
 }
 @Override public String getType(Uri uri){return "application/pdf";}
 @Override public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{if(!"r".equals(mode))throw new FileNotFoundException();return ParcelFileDescriptor.open(resolve(uri),ParcelFileDescriptor.MODE_READ_ONLY);}
 @Override public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sort){
  try{File f=resolve(uri);String[] cols=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;MatrixCursor c=new MatrixCursor(cols);Object[] row=new Object[cols.length];for(int i=0;i<cols.length;i++){if(OpenableColumns.DISPLAY_NAME.equals(cols[i]))row[i]=f.getName();else if(OpenableColumns.SIZE.equals(cols[i]))row[i]=f.length();}c.addRow(row);return c;}catch(FileNotFoundException e){return null;}
 }
 @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
 @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
 @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
}
